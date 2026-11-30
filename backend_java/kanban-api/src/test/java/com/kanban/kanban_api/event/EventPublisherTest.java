package com.kanban.kanban_api.event;

import com.kanban.kanban_api.model.dto.TaskResponse;
import com.kanban.kanban_api.model.enums.TaskPriority;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

@ExtendWith(MockitoExtension.class)
class EventPublisherTest {

    private final JsonMapper objectMapper = JsonMapper.builder().build();

    @Mock
    private StringRedisTemplate redis;

    @AfterEach
    void tearDown() {
        RequestContextHolder.resetRequestAttributes();
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.clearSynchronization();
        }
        TransactionSynchronizationManager.setActualTransactionActive(false);
    }

    @Test
    void publishTaskAssignedShouldSerializeCleanJsonWithRequestHeaders() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(EventPublisher.SOCKET_ID_HEADER, "  sock-1  ");
        request.addHeader(EventPublisher.CORRELATION_ID_HEADER, "  corr-1  ");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

        EventPublisher publisher = new EventPublisher(redis, objectMapper, Runnable::run);
        UUID actorId = UUID.randomUUID();
        TaskResponse task = sampleTask(UUID.randomUUID());

        publisher.publishTaskAssigned(task, null, actorId);

        ArgumentCaptor<String> jsonCaptor = ArgumentCaptor.forClass(String.class);
        verify(redis).convertAndSend(eq("domain.events.TaskAssigned"), jsonCaptor.capture());

        JsonNode root = objectMapper.readTree(jsonCaptor.getValue());
        assertThat(root.has("@class")).isFalse();
        assertThat(root.get("type").asString()).isEqualTo("TaskAssigned");
        assertThat(UUID.fromString(root.get("eventId").asString())).isNotNull();
        assertThat(root.get("correlationId").asString()).isEqualTo("corr-1");
        assertThat(root.get("projectId").asString()).isEqualTo(task.projectId().toString());
        assertThat(root.get("actorId").asString()).isEqualTo(actorId.toString());
        assertThat(root.get("socketId").asString()).isEqualTo("sock-1");
        assertThat(Instant.parse(root.get("occurredAt").asString())).isNotNull();
        assertThat(root.get("taskId").asString()).isEqualTo(task.id().toString());
        assertThat(root.get("assigneeId").asString()).isEqualTo(task.assignedTo().toString());
        assertThat(root.get("assignedBy").asString()).isEqualTo(actorId.toString());
        assertThat(root.has("previousAssigneeId")).isTrue();
        assertThat(root.get("previousAssigneeId").isNull()).isTrue();
        assertThat(root.at("/payload/task/id").asString()).isEqualTo(task.id().toString());
        assertThat(root.at("/payload/task/column_id").asString()).isEqualTo(task.columnId().toString());
        assertThat(root.at("/payload/task/assigned_to").asString()).isEqualTo(task.assignedTo().toString());
    }

    @Test
    void publishShouldReuseGeneratedCorrelationIdAcrossEventsInSameRequestAndSanitizeBadHeaders() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(EventPublisher.SOCKET_ID_HEADER, "bad\nsocket");
        request.addHeader(EventPublisher.CORRELATION_ID_HEADER, "x".repeat(129));
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

        EventPublisher publisher = new EventPublisher(redis, objectMapper, Runnable::run);
        UUID projectId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();
        TaskResponse task = sampleTask(UUID.randomUUID());

        publisher.publish("TaskCreated", projectId, actorId, Map.of("task", task));
        publisher.publishTaskAssigned(task, null, actorId);

        ArgumentCaptor<String> jsonCaptor = ArgumentCaptor.forClass(String.class);
        verify(redis, times(2)).convertAndSend(anyString(), jsonCaptor.capture());

        JsonNode first = objectMapper.readTree(jsonCaptor.getAllValues().get(0));
        JsonNode second = objectMapper.readTree(jsonCaptor.getAllValues().get(1));
        assertThat(first.get("socketId").isNull()).isTrue();
        assertThat(UUID.fromString(first.get("correlationId").asString())).isNotNull();
        assertThat(second.get("correlationId").asString()).isEqualTo(first.get("correlationId").asString());
    }

    @Test
    void publishShouldDeferUntilAfterCommitAndDispatchAsync() {
        AtomicReference<Runnable> scheduled = new AtomicReference<>();
        Executor capturingExecutor = scheduled::set;
        EventPublisher publisher = new EventPublisher(redis, objectMapper, capturingExecutor);

        TransactionSynchronizationManager.initSynchronization();
        TransactionSynchronizationManager.setActualTransactionActive(true);

        publisher.publishTaskAssigned(sampleTask(UUID.randomUUID()), null, UUID.randomUUID());

        assertThat(scheduled.get()).isNull();
        verify(redis, never()).convertAndSend(anyString(), anyString());

        List<TransactionSynchronization> syncs = TransactionSynchronizationManager.getSynchronizations();
        syncs.forEach(TransactionSynchronization::afterCommit);

        assertThat(scheduled.get()).isNotNull();
        verify(redis, never()).convertAndSend(anyString(), anyString());

        scheduled.get().run();
        verify(redis).convertAndSend(eq("domain.events.TaskAssigned"), anyString());
    }

    @Test
    void publishShouldNotSendWhenTransactionRollsBack() {
        EventPublisher publisher = new EventPublisher(redis, objectMapper, Runnable::run);

        TransactionSynchronizationManager.initSynchronization();
        TransactionSynchronizationManager.setActualTransactionActive(true);

        publisher.publishTaskAssigned(sampleTask(UUID.randomUUID()), null, UUID.randomUUID());
        TransactionSynchronizationManager.getSynchronizations()
                .forEach(sync -> sync.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK));

        verify(redis, never()).convertAndSend(anyString(), anyString());
    }

    @Test
    void publishShouldSwallowRedisAndExecutorFailures() {
        EventPublisher failingRedis = new EventPublisher(redis, objectMapper, Runnable::run);
        doThrow(new RedisConnectionFailureException("redis down"))
                .when(redis)
                .convertAndSend(eq("domain.events.TaskAssigned"), anyString());

        assertThatCode(() -> failingRedis.publishTaskAssigned(sampleTask(UUID.randomUUID()), null, UUID.randomUUID()))
                .doesNotThrowAnyException();

        Executor rejectingExecutor = cmd -> {
            throw new RejectedExecutionException("queue full");
        };
        EventPublisher fullQueue = new EventPublisher(redis, objectMapper, rejectingExecutor);

        assertThatCode(() -> fullQueue.publishTaskAssigned(sampleTask(UUID.randomUUID()), null, UUID.randomUUID()))
                .doesNotThrowAnyException();
    }

    private static TaskResponse sampleTask(UUID assigneeId) {
        Instant now = Instant.parse("2026-11-27T12:00:00Z");
        return new TaskResponse(
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                "Assign me",
                null,
                TaskPriority.MEDIUM,
                null,
                assigneeId,
                now,
                now
        );
    }
}
