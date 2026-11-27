package com.kanban.kanban_api.repository;

import com.kanban.kanban_api.model.entity.BoardColumn;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BoardColumnRepository extends JpaRepository<BoardColumn, UUID> {

    @Query("""
            SELECT c FROM BoardColumn c
            JOIN FETCH c.project p
            LEFT JOIN ProjectMember pm ON pm.project = p AND pm.user.id = :userId
            WHERE c.id = :columnId AND (p.owner.id = :userId OR pm.user.id IS NOT NULL)
            """)
    Optional<BoardColumn> findByIdAccessibleByUserId(
            @Param("columnId") UUID columnId,
            @Param("userId") UUID userId
    );

    List<BoardColumn> findByProjectIdOrderByOrderIndexAsc(UUID projectId);

    long countByProjectId(UUID projectId);

    @Query("SELECT MAX(c.orderIndex) FROM BoardColumn c WHERE c.project.id = :projectId")
    Optional<Integer> findMaxOrderIndexByProjectId(@Param("projectId") UUID projectId);
}
