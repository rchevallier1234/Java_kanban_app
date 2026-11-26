package com.kanban.kanban_api.exception;

public class EmailAlreadyExistsException extends RuntimeException {

    public static final String DEFAULT_MESSAGE = "An account already exists with this email";

    public EmailAlreadyExistsException() {
        super(DEFAULT_MESSAGE);
    }

    public EmailAlreadyExistsException(String message) {
        super(message);
    }
}
