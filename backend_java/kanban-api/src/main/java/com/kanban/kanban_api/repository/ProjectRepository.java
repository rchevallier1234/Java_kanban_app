package com.kanban.kanban_api.repository;

import com.kanban.kanban_api.model.entity.Project;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectRepository extends JpaRepository<Project, UUID> {

    @Query("""
            SELECT DISTINCT p FROM Project p
            JOIN FETCH p.owner
            LEFT JOIN ProjectMember pm ON pm.project = p AND pm.user.id = :userId
            WHERE p.owner.id = :userId OR pm.user.id IS NOT NULL
            ORDER BY p.createdAt ASC
            """)
    List<Project> findAllAccessibleByUserId(@Param("userId") UUID userId);

    @Query("""
            SELECT p FROM Project p
            JOIN FETCH p.owner
            LEFT JOIN ProjectMember pm ON pm.project = p AND pm.user.id = :userId
            WHERE p.id = :projectId AND (p.owner.id = :userId OR pm.user.id IS NOT NULL)
            """)
    Optional<Project> findByIdAccessibleByUserId(
            @Param("projectId") UUID projectId,
            @Param("userId") UUID userId
    );
}
