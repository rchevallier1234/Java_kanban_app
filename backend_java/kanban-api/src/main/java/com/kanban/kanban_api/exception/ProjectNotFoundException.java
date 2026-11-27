package com.kanban.kanban_api.exception;

public class ProjectNotFoundException extends RuntimeException {

    public static final String DEFAULT_MESSAGE = "Project not found";

    public ProjectNotFoundException() {
        super(DEFAULT_MESSAGE);
    }

    public ProjectNotFoundException(String message) {
        super(message);
    }
}
