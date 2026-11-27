package com.kanban.kanban_api.repository;

import com.kanban.kanban_api.model.entity.Task;
import com.kanban.kanban_api.model.entity.TaskPriority;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface TaskRepository extends JpaRepository<Task, UUID> {

    @EntityGraph(attributePaths = {"column", "assignedTo"})
    List<Task> findByProjectIdOrderByCreatedAtAsc(UUID projectId);

    @EntityGraph(attributePaths = {"column", "assignedTo"})
    List<Task> findByProjectIdAndPriorityOrderByCreatedAtAsc(UUID projectId, TaskPriority priority);

    @EntityGraph(attributePaths = {"column", "assignedTo"})
    List<Task> findByProjectIdAndDueDateGreaterThanEqualAndDueDateLessThanOrderByCreatedAtAsc(
            UUID projectId,
            Instant dueDateStart,
            Instant dueDateEnd
    );

    @EntityGraph(attributePaths = {"column", "assignedTo"})
    List<Task> findByProjectIdAndPriorityAndDueDateGreaterThanEqualAndDueDateLessThanOrderByCreatedAtAsc(
            UUID projectId,
            TaskPriority priority,
            Instant dueDateStart,
            Instant dueDateEnd
    );
}
