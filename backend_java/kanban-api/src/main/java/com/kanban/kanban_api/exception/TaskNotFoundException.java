package com.kanban.kanban_api.exception;

public class TaskNotFoundException extends RuntimeException {

    public static final String DEFAULT_MESSAGE = "Task not found";

    public TaskNotFoundException() {
        super(DEFAULT_MESSAGE);
    }

    public TaskNotFoundException(String message) {
        super(message);
    }
}
