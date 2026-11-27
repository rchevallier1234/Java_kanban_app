package com.kanban.kanban_api.exception;

public class ColumnNotFoundException extends RuntimeException {

    public static final String DEFAULT_MESSAGE = "Column not found";

    public ColumnNotFoundException() {
        super(DEFAULT_MESSAGE);
    }

    public ColumnNotFoundException(String message) {
        super(message);
    }
}
