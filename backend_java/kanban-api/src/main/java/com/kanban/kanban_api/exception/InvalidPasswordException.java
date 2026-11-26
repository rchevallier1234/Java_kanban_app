package com.kanban.kanban_api.exception;

public class InvalidPasswordException extends RuntimeException {

    public static final String DEFAULT_MESSAGE = "Password is incorrect";

    public InvalidPasswordException() {
        super(DEFAULT_MESSAGE);
    }

    public InvalidPasswordException(String message) {
        super(message);
    }
}
