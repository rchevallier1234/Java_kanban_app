package com.kanban.kanban_api.repository;

import com.kanban.kanban_api.model.entity.BoardColumn;
import com.kanban.kanban_api.model.entity.Task;
import com.kanban.kanban_api.model.enums.TaskPriority;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TaskRepository extends JpaRepository<Task, UUID> {

    @EntityGraph(attributePaths = {"column", "project", "project.owner", "assignedTo"})
    @Query("""
            SELECT t FROM Task t
            JOIN t.project p
            LEFT JOIN ProjectMember pm ON pm.project = p AND pm.user.id = :userId
            WHERE t.id = :taskId AND (p.owner.id = :userId OR pm.user.id IS NOT NULL)
            """)
    Optional<Task> findByIdAccessibleByUserId(
            @Param("taskId") UUID taskId,
            @Param("userId") UUID userId
    );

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

    boolean existsByColumnId(UUID columnId);

    @Modifying(flushAutomatically = true)
    @Query("UPDATE Task t SET t.column = :targetColumn WHERE t.column.id = :sourceColumnId")
    int moveTasksToColumn(
            @Param("sourceColumnId") UUID sourceColumnId,
            @Param("targetColumn") BoardColumn targetColumn
    );
}
