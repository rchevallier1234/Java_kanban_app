package com.kanban.kanban_api.repository;

import com.kanban.kanban_api.model.entity.ProjectMember;
import com.kanban.kanban_api.model.entity.ProjectMemberId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectMemberRepository extends JpaRepository<ProjectMember, ProjectMemberId> {

    @Query("""
            SELECT pm FROM ProjectMember pm
            JOIN FETCH pm.user
            WHERE pm.project.id = :projectId
            ORDER BY pm.joinedAt ASC
            """)
    List<ProjectMember> findByProjectIdWithUserOrderByJoinedAtAsc(@Param("projectId") UUID projectId);

    @Query("""
            SELECT pm FROM ProjectMember pm
            WHERE pm.id.projectId IN :projectIds AND pm.id.userId = :userId
            """)
    List<ProjectMember> findByProjectIdsAndUserId(
            @Param("projectIds") Collection<UUID> projectIds,
            @Param("userId") UUID userId
    );

    Optional<ProjectMember> findByProjectIdAndUserId(UUID projectId, UUID userId);

    boolean existsByProjectIdAndUserId(UUID projectId, UUID userId);
}
