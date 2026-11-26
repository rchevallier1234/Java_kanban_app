package com.kanban.kanban_api.exception;

import org.hibernate.exception.ConstraintViolationException;

import java.sql.SQLException;
import java.util.Locale;

public final class DatabaseExceptionUtils {

    private static final String POSTGRES_UNIQUE_VIOLATION_SQL_STATE = "23505";

    private DatabaseExceptionUtils() {
    }

    public static boolean isEmailUniqueViolation(Throwable throwable) {
        Throwable current = throwable;
        while (current != null) {
            if (current instanceof ConstraintViolationException cve) {
                if (POSTGRES_UNIQUE_VIOLATION_SQL_STATE.equals(cve.getSQLState())) {
                    String constraintName = cve.getConstraintName();
                    return constraintName == null
                            || constraintName.toLowerCase(Locale.ROOT).contains("email");
                }
            } else if (current instanceof SQLException sqlEx) {
                if (POSTGRES_UNIQUE_VIOLATION_SQL_STATE.equals(sqlEx.getSQLState())) {
                    String message = sqlEx.getMessage();
                    return message == null
                            || message.toLowerCase(Locale.ROOT).contains("email");
                }
            }
            current = current.getCause();
        }
        return false;
    }
}
