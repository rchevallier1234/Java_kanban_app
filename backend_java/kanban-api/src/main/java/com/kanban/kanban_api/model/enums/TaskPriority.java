package com.kanban.kanban_api.model.enums;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.kanban.kanban_api.exception.InvalidTaskException;

import java.util.Locale;

public enum TaskPriority {
    LOW,
    MEDIUM,
    HIGH,
    URGENT;

    @JsonCreator
    public static TaskPriority fromValue(String value) {
        if (value == null) {
            return null;
        }
        String normalized = value.trim().toUpperCase(Locale.ROOT);
        try {
            return TaskPriority.valueOf(normalized);
        } catch (IllegalArgumentException ex) {
            throw new InvalidTaskException("Priority must be one of: LOW, MEDIUM, HIGH, URGENT");
        }
    }
}
