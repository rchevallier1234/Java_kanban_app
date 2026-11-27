package com.kanban.kanban_api.exception;

import com.kanban.kanban_api.model.dto.RenameColumnRequest;
import com.kanban.kanban_api.model.dto.UpdateTaskRequest;
import com.kanban.kanban_api.model.enums.TaskPriority;
import tools.jackson.databind.exc.InvalidFormatException;
import tools.jackson.databind.exc.UnrecognizedPropertyException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.TypeMismatchException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request
    ) {
        Map<String, List<String>> errors = new LinkedHashMap<>();
        for (FieldError error : ex.getBindingResult().getFieldErrors()) {
            String message = Objects.requireNonNullElse(error.getDefaultMessage(), "Invalid value");
            List<String> fieldMessages = errors.computeIfAbsent(error.getField(), _ -> new ArrayList<>());
            if (!fieldMessages.contains(message)) {
                fieldMessages.add(message);
            }
        }

        String primaryMessage = resolvePrimaryValidationMessage(errors);
        ProblemDetail problem = buildProblemDetail(HttpStatus.BAD_REQUEST, "Validation failed", primaryMessage);
        problem.setProperty("errors", errors);

        return ResponseEntity.status(HttpStatus.BAD_REQUEST).headers(headers).body(problem);
    }

    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(
            HttpMessageNotReadableException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request
    ) {
        ProblemDetail problem = buildProblemDetail(
                HttpStatus.BAD_REQUEST,
                "Malformed request",
                resolveMessageNotReadableDetail(ex)
        );
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).headers(headers).body(problem);
    }

    @Override
    protected ResponseEntity<Object> handleTypeMismatch(
            TypeMismatchException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request
    ) {
        String detail = "Invalid request parameter";
        if (ex instanceof MethodArgumentTypeMismatchException mismatch
                && UUID.class.equals(mismatch.getRequiredType())) {
            detail = "Invalid " + mismatch.getName() + " format";
        }
        ProblemDetail problem = buildProblemDetail(HttpStatus.BAD_REQUEST, "Bad request", detail);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).headers(headers).body(problem);
    }

    @ExceptionHandler(EmailAlreadyExistsException.class)
    public ProblemDetail handleEmailAlreadyExists(EmailAlreadyExistsException ex) {
        String detail = Objects.requireNonNullElse(ex.getMessage(), EmailAlreadyExistsException.DEFAULT_MESSAGE);
        return buildProblemDetail(HttpStatus.CONFLICT, "Conflict", detail);
    }

    @ExceptionHandler(UserNotFoundException.class)
    public ProblemDetail handleUserNotFound(UserNotFoundException ex) {
        String detail = Objects.requireNonNullElse(ex.getMessage(), UserNotFoundException.DEFAULT_MESSAGE);
        return buildProblemDetail(HttpStatus.NOT_FOUND, "Not found", detail);
    }

    @ExceptionHandler(ProjectNotFoundException.class)
    public ProblemDetail handleProjectNotFound(ProjectNotFoundException ex) {
        String detail = Objects.requireNonNullElse(ex.getMessage(), ProjectNotFoundException.DEFAULT_MESSAGE);
        return buildProblemDetail(HttpStatus.NOT_FOUND, "Not found", detail);
    }

    @ExceptionHandler(TaskNotFoundException.class)
    public ProblemDetail handleTaskNotFound(TaskNotFoundException ex) {
        String detail = Objects.requireNonNullElse(ex.getMessage(), TaskNotFoundException.DEFAULT_MESSAGE);
        return buildProblemDetail(HttpStatus.NOT_FOUND, "Not found", detail);
    }

    @ExceptionHandler(ColumnNotFoundException.class)
    public ProblemDetail handleColumnNotFound(ColumnNotFoundException ex) {
        String detail = Objects.requireNonNullElse(ex.getMessage(), ColumnNotFoundException.DEFAULT_MESSAGE);
        return buildProblemDetail(HttpStatus.NOT_FOUND, "Not found", detail);
    }

    @ExceptionHandler(InvalidColumnException.class)
    public ProblemDetail handleInvalidColumn(InvalidColumnException ex) {
        String detail = Objects.requireNonNullElse(ex.getMessage(), "Invalid column request");
        return buildProblemDetail(HttpStatus.BAD_REQUEST, "Bad request", detail);
    }

    @ExceptionHandler(ColumnNotEmptyException.class)
    public ProblemDetail handleColumnNotEmpty(ColumnNotEmptyException ex) {
        String detail = Objects.requireNonNullElse(ex.getMessage(), ColumnNotEmptyException.DEFAULT_MESSAGE);
        return buildProblemDetail(HttpStatus.CONFLICT, "Conflict", detail);
    }

    @ExceptionHandler(InvalidTaskException.class)
    public ProblemDetail handleInvalidTask(InvalidTaskException ex) {
        String detail = Objects.requireNonNullElse(ex.getMessage(), "Invalid task request");
        return buildProblemDetail(HttpStatus.BAD_REQUEST, "Bad request", detail);
    }

    @ExceptionHandler(InvalidFilterException.class)
    public ProblemDetail handleInvalidFilter(InvalidFilterException ex) {
        String detail = Objects.requireNonNullElse(ex.getMessage(), "Invalid filter parameter");
        return buildProblemDetail(HttpStatus.BAD_REQUEST, "Bad request", detail);
    }

    @ExceptionHandler(InvalidPasswordException.class)
    public ProblemDetail handleInvalidPassword(InvalidPasswordException ex) {
        String detail = Objects.requireNonNullElse(ex.getMessage(), InvalidPasswordException.DEFAULT_MESSAGE);
        return buildProblemDetail(HttpStatus.BAD_REQUEST, "Bad request", detail);
    }

    @ExceptionHandler(BadCredentialsException.class)
    public ProblemDetail handleBadCredentials(BadCredentialsException ex) {
        return buildProblemDetail(HttpStatus.UNAUTHORIZED, "Unauthorized", "Invalid email or password");
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ProblemDetail handleAccessDenied(AccessDeniedException ex) {
        return buildProblemDetail(HttpStatus.FORBIDDEN, "Forbidden", "Access denied");
    }

    @ExceptionHandler(Exception.class)
    public ProblemDetail handleUnexpected(Exception ex) {
        log.error("Unhandled exception", ex);
        return buildProblemDetail(HttpStatus.INTERNAL_SERVER_ERROR, "Internal server error", "An unexpected error occurred");
    }

    private String resolvePrimaryValidationMessage(Map<String, List<String>> errors) {
        List<String> emailErrors = errors.get("email");
        if (emailErrors != null && !emailErrors.isEmpty()) {
            return emailErrors.getFirst();
        }
        for (List<String> messages : errors.values()) {
            if (messages != null && !messages.isEmpty()) {
                return messages.getFirst();
            }
        }
        return "Request validation failed";
    }

    private String resolveMessageNotReadableDetail(HttpMessageNotReadableException ex) {
        for (Throwable cause = ex.getCause(); cause != null; cause = cause.getCause()) {
            if (cause instanceof InvalidTaskException invalidTask && invalidTask.getMessage() != null) {
                return invalidTask.getMessage();
            }
            if (cause instanceof InvalidColumnException invalidColumn && invalidColumn.getMessage() != null) {
                return invalidColumn.getMessage();
            }
            if (cause instanceof UnrecognizedPropertyException unrecognized) {
                if (UpdateTaskRequest.class.equals(unrecognized.getReferringClass())) {
                    return "Only title, description, priority, due_date, and assigned_to can be updated";
                }
                if (RenameColumnRequest.class.equals(unrecognized.getReferringClass())) {
                    return "Only name can be updated";
                }
            }
            if (cause instanceof InvalidFormatException invalidFormat) {
                Class<?> targetType = invalidFormat.getTargetType();
                if (TaskPriority.class.equals(targetType)) {
                    return "Priority must be one of: LOW, MEDIUM, HIGH, URGENT";
                }
                if (Instant.class.equals(targetType)) {
                    return "Due date must be a valid ISO date string";
                }
                if (Integer.class.equals(targetType) || int.class.equals(targetType)) {
                    boolean isOrderIndexField = invalidFormat.getPath().stream()
                            .map(ref -> ref.getPropertyName())
                            .anyMatch(name -> "orderIndex".equals(name) || "order_index".equals(name));
                    if (isOrderIndexField) {
                        return "Order index must be a non-negative integer";
                    }
                }
                if (UUID.class.equals(targetType)) {
                    boolean isAssigneeField = invalidFormat.getPath().stream()
                            .map(ref -> ref.getPropertyName())
                            .anyMatch(name -> "assignedTo".equals(name) || "assigned_to".equals(name));
                    if (isAssigneeField) {
                        return "Assigned user ID must be a valid UUID";
                    }
                }
            }
        }
        return "Request body is missing or malformed";
    }

    private ProblemDetail buildProblemDetail(HttpStatus status, String title, String detail) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title);
        problem.setProperty("error", detail);
        problem.setProperty("timestamp", Instant.now());
        return problem;
    }
}
