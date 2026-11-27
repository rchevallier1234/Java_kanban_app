package com.kanban.kanban_api.repository;

import com.kanban.kanban_api.model.entity.BoardColumn;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface BoardColumnRepository extends JpaRepository<BoardColumn, UUID> {

    List<BoardColumn> findByProjectIdOrderByOrderIndexAsc(UUID projectId);
}
