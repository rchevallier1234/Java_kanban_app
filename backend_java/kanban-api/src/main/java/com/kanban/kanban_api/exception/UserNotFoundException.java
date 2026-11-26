package com.kanban.kanban_api.exception;

public class UserNotFoundException extends RuntimeException {

    public static final String DEFAULT_MESSAGE = "User not found";

    public UserNotFoundException() {
        super(DEFAULT_MESSAGE);
    }

    public UserNotFoundException(String message) {
        super(message);
    }
}
