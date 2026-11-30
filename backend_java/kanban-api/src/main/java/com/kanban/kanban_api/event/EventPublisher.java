package com.kanban.kanban_api.event;

import com.kanban.kanban_api.model.dto.ColumnSummaryResponse;
import com.kanban.kanban_api.model.dto.ProjectMemberResponse;
import com.kanban.kanban_api.model.dto.TaskResponse;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

@Component
public class EventPublisher {

    public static final String CHANNEL_PREFIX = "domain.events.";
    public static final String SOCKET_ID_HEADER = "X-Socket-ID";
    public static final String CORRELATION_ID_HEADER = "X-Correlation-ID";

    public static final String EVENT_TASK_ASSIGNED = "TaskAssigned";
    public static final String EVENT_TASK_CREATED = "TaskCreated";
    public static final String EVENT_TASK_UPDATED = "TaskUpdated";
    public static final String EVENT_TASK_MOVED = "TaskMoved";
    public static final String EVENT_TASK_DELETED = "TaskDeleted";
    public static final String EVENT_COLUMN_CREATED = "ColumnCreated";
    public static final String EVENT_COLUMN_RENAMED = "ColumnRenamed";
    public static final String EVENT_COLUMNS_REORDERED = "ColumnsReordered";
    public static final String EVENT_COLUMN_DELETED = "ColumnDeleted";
    public static final String EVENT_MEMBER_JOINED = "MemberJoined";
    public static final String EVENT_MEMBER_REMOVED = "MemberRemoved";

    private static final Logger log = LoggerFactory.getLogger(EventPublisher.class);
    private static final String CORRELATION_ID_ATTR = EventPublisher.class.getName() + ".correlationId";
    private static final Pattern SAFE_ID = Pattern.compile("^[A-Za-z0-9._:-]{1,128}$");

    private final StringRedisTemplate redis;
    private final ObjectMapper objectMapper;
    private final Executor executor;
    private final boolean ownsExecutor;

    @Autowired
    public EventPublisher(StringRedisTemplate redis, ObjectMapper objectMapper) {
        this(redis, objectMapper, createExecutor(), true);
    }

    EventPublisher(StringRedisTemplate redis, ObjectMapper objectMapper, Executor executor) {
        this(redis, objectMapper, executor, false);
    }

    private EventPublisher(StringRedisTemplate redis, ObjectMapper objectMapper, Executor executor, boolean ownsExecutor) {
        this.redis = Objects.requireNonNull(redis, "redis must not be null");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper must not be null");
        this.executor = Objects.requireNonNull(executor, "executor must not be null");
        this.ownsExecutor = ownsExecutor;
    }

    public void publish(String eventType, UUID projectId, UUID actorId, Map<String, ?> payload) {
        if (eventType == null || eventType.isBlank()) {
            throw new IllegalArgumentException("eventType must not be blank");
        }
        Objects.requireNonNull(projectId, "projectId must not be null");
        Map<String, Object> envelope = buildEnvelope(eventType, projectId, actorId, payload != null ? payload : Map.of());
        sendAfterCommit(eventType, envelope);
    }

    public void publishTaskAssigned(TaskResponse task, UUID previousAssigneeId, UUID actorId) {
        Objects.requireNonNull(task, "task must not be null");
        Map<String, Object> envelope = buildEnvelope(EVENT_TASK_ASSIGNED, task.projectId(), actorId, Map.of("task", task));
        envelope.put("taskId", task.id());
        envelope.put("assigneeId", task.assignedTo());
        envelope.put("assignedBy", actorId);
        envelope.put("previousAssigneeId", previousAssigneeId);
        sendAfterCommit(EVENT_TASK_ASSIGNED, envelope);
    }

    public void publishTaskCreated(TaskResponse task, UUID actorId) {
        Objects.requireNonNull(task, "task must not be null");
        publish(EVENT_TASK_CREATED, task.projectId(), actorId, Map.of("task", task));
    }

    public void publishTaskUpdated(TaskResponse task, UUID actorId) {
        Objects.requireNonNull(task, "task must not be null");
        publish(EVENT_TASK_UPDATED, task.projectId(), actorId, Map.of("task", task));
    }

    public void publishTaskMoved(TaskResponse task, UUID actorId) {
        Objects.requireNonNull(task, "task must not be null");
        publish(EVENT_TASK_MOVED, task.projectId(), actorId, Map.of("task", task));
    }

    public void publishTaskDeleted(UUID projectId, UUID taskId, UUID actorId) {
        Objects.requireNonNull(taskId, "taskId must not be null");
        publish(EVENT_TASK_DELETED, projectId, actorId, Map.of("taskId", taskId));
    }

    public void publishColumnCreated(ColumnSummaryResponse column, UUID actorId) {
        Objects.requireNonNull(column, "column must not be null");
        publish(EVENT_COLUMN_CREATED, column.projectId(), actorId, Map.of("column", column));
    }

    public void publishColumnRenamed(ColumnSummaryResponse column, UUID actorId) {
        Objects.requireNonNull(column, "column must not be null");
        publish(EVENT_COLUMN_RENAMED, column.projectId(), actorId, Map.of("column", column));
    }

    public void publishColumnsReordered(UUID projectId, List<ColumnSummaryResponse> columns, UUID actorId) {
        Objects.requireNonNull(columns, "columns must not be null");
        publish(EVENT_COLUMNS_REORDERED, projectId, actorId, Map.of("columns", List.copyOf(columns)));
    }

    public void publishColumnDeleted(UUID projectId, UUID columnId, UUID actorId) {
        Objects.requireNonNull(columnId, "columnId must not be null");
        publish(EVENT_COLUMN_DELETED, projectId, actorId, Map.of("columnId", columnId));
    }

    public void publishMemberJoined(UUID projectId, ProjectMemberResponse member, UUID actorId) {
        Objects.requireNonNull(member, "member must not be null");
        publish(EVENT_MEMBER_JOINED, projectId, actorId, Map.of("member", member));
    }

    public void publishMemberRemoved(UUID projectId, UUID removedUserId, UUID actorId) {
        Objects.requireNonNull(removedUserId, "removedUserId must not be null");
        publish(EVENT_MEMBER_REMOVED, projectId, actorId, Map.of("userId", removedUserId));
    }

    @PreDestroy
    void shutdown() {
        if (!ownsExecutor || !(executor instanceof ExecutorService pool)) {
            return;
        }
        pool.shutdown();
        try {
            if (!pool.awaitTermination(2, TimeUnit.SECONDS)) {
                pool.shutdownNow();
            }
        } catch (InterruptedException ex) {
            pool.shutdownNow();
            Thread.currentThread().interrupt();
        }
    }

    private Map<String, Object> buildEnvelope(String eventType, UUID projectId, UUID actorId, Map<String, ?> payload) {
        HttpServletRequest request = currentRequest();
        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("type", eventType);
        envelope.put("eventId", UUID.randomUUID());
        envelope.put("correlationId", resolveCorrelationId(request));
        envelope.put("projectId", projectId);
        envelope.put("actorId", actorId);
        envelope.put("socketId", request != null ? sanitizeId(request.getHeader(SOCKET_ID_HEADER)) : null);
        envelope.put("occurredAt", Instant.now().truncatedTo(ChronoUnit.MILLIS));
        envelope.put("payload", payload);
        return envelope;
    }

    private void sendAfterCommit(String eventType, Map<String, Object> envelope) {
        if (TransactionSynchronizationManager.isSynchronizationActive()
                && TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    dispatch(eventType, envelope);
                }
            });
            return;
        }
        dispatch(eventType, envelope);
    }

    private void dispatch(String eventType, Map<String, Object> envelope) {
        String channel = CHANNEL_PREFIX + eventType;
        try {
            executor.execute(() -> {
                try {
                    redis.convertAndSend(channel, objectMapper.writeValueAsString(envelope));
                    log.debug("Published event: type={}, eventId={}, correlationId={}, projectId={}",
                            eventType, envelope.get("eventId"), envelope.get("correlationId"), envelope.get("projectId"));
                } catch (RuntimeException ex) {
                    log.error("Failed to publish event: type={}, channel={}, eventId={}, correlationId={}",
                            eventType, channel, envelope.get("eventId"), envelope.get("correlationId"), ex);
                }
            });
        } catch (RuntimeException ex) {
            log.error("Failed to schedule event publish: type={}, eventId={}", eventType, envelope.get("eventId"), ex);
        }
    }

    private static HttpServletRequest currentRequest() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs
                ? attrs.getRequest()
                : null;
    }

    private static String resolveCorrelationId(HttpServletRequest request) {
        if (request == null) {
            return UUID.randomUUID().toString();
        }
        if (request.getAttribute(CORRELATION_ID_ATTR) instanceof String existing && !existing.isEmpty()) {
            return existing;
        }
        String sanitized = sanitizeId(request.getHeader(CORRELATION_ID_HEADER));
        String resolved = sanitized != null ? sanitized : UUID.randomUUID().toString();
        request.setAttribute(CORRELATION_ID_ATTR, resolved);
        return resolved;
    }

    private static String sanitizeId(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return SAFE_ID.matcher(trimmed).matches() ? trimmed : null;
    }

    private static ExecutorService createExecutor() {
        ThreadPoolExecutor pool = new ThreadPoolExecutor(
                2, 4, 60L, TimeUnit.SECONDS,
                new ArrayBlockingQueue<>(256),
                Thread.ofPlatform().daemon().name("event-pub-", 1).factory(),
                (r, exec) -> log.warn("Dropping event publish task: executor queue is full")
        );
        pool.allowCoreThreadTimeOut(true);
        return pool;
    }
}
