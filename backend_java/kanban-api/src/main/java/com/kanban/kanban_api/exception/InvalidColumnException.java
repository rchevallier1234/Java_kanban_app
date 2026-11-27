package com.kanban.kanban_api.exception;

public class InvalidColumnException extends RuntimeException {

    public InvalidColumnException(String message) {
        super(message);
    }
}
