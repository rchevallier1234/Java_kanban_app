package com.kanban.kanban_api.exception;

public class ColumnNotEmptyException extends RuntimeException {

    public static final String DEFAULT_MESSAGE =
            "Cannot delete non-empty column without specifying moveToColumnId or cascade";

    public ColumnNotEmptyException() {
        super(DEFAULT_MESSAGE);
    }

    public ColumnNotEmptyException(String message) {
        super(message);
    }
}
