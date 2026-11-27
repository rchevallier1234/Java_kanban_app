package com.kanban.kanban_api.service;

import com.kanban.kanban_api.exception.EmailAlreadyExistsException;
import com.kanban.kanban_api.mapper.AuthMapper;
import com.kanban.kanban_api.model.dto.LoginRequest;
import com.kanban.kanban_api.model.dto.RegisterRequest;
import com.kanban.kanban_api.model.dto.RegisterResponse;
import com.kanban.kanban_api.model.entity.User;
import com.kanban.kanban_api.repository.UserRepository;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private TokenService tokenService;

    private PasswordEncoder passwordEncoder;
    private AuthService authService;

    @BeforeEach
    void setUp() {
        passwordEncoder = Mockito.spy(new BCryptPasswordEncoder());
        authService = new AuthService(userRepository, passwordEncoder, tokenService, new AuthMapper());
    }

    @Test
    void registerUserShouldNormalizeEmailHashPasswordAndPersist() {
        UUID generatedId = UUID.randomUUID();
        when(userRepository.existsByEmail("alice@example.com")).thenReturn(false);
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(invocation -> {
            User input = invocation.getArgument(0);
            return new User(generatedId, input.getEmail(), input.getPasswordHash());
        });

        RegisterResponse result = authService.registerUser(new RegisterRequest("  Alice@Example.com  ", "LongPassword1234!"));

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).saveAndFlush(captor.capture());
        User persisted = captor.getValue();

        assertThat(persisted.getId()).isNull();
        assertThat(persisted.getEmail()).isEqualTo("alice@example.com");
        assertThat(persisted.getPasswordHash()).isNotEqualTo("LongPassword1234!");
        assertThat(passwordEncoder.matches("LongPassword1234!", persisted.getPasswordHash())).isTrue();

        assertThat(result.user().id()).isEqualTo(generatedId);
        assertThat(result.user().email()).isEqualTo("alice@example.com");
    }

    @Test
    void registerUserShouldThrowConflictWhenEmailAlreadyExists() {
        when(userRepository.existsByEmail("alice@example.com")).thenReturn(true);

        assertThatThrownBy(() -> authService.registerUser(new RegisterRequest("alice@example.com", "LongPassword1234!")))
                .isInstanceOf(EmailAlreadyExistsException.class)
                .hasMessage("An account already exists with this email");

        verify(userRepository, never()).saveAndFlush(any());
    }

    @Test
    void registerUserShouldTranslateDuplicateConstraintViolationToConflict() {
        when(userRepository.existsByEmail("alice@example.com")).thenReturn(false);
        ConstraintViolationException hibernateEx = new ConstraintViolationException(
                "duplicate key value violates unique constraint",
                new SQLException("duplicate key", "23505"),
                "users_email_key"
        );
        when(userRepository.saveAndFlush(any(User.class)))
                .thenThrow(new DataIntegrityViolationException("duplicate", hibernateEx));

        assertThatThrownBy(() -> authService.registerUser(new RegisterRequest("alice@example.com", "LongPassword1234!")))
                .isInstanceOf(EmailAlreadyExistsException.class)
                .hasMessage("An account already exists with this email");
    }

    @Test
    void registerUserShouldRethrowNonEmailDataIntegrityViolation() {
        when(userRepository.existsByEmail("alice@example.com")).thenReturn(false);
        ConstraintViolationException notNullEx = new ConstraintViolationException(
                "null value in column",
                new SQLException("not null violation", "23502"),
                "other_constraint"
        );
        when(userRepository.saveAndFlush(any(User.class)))
                .thenThrow(new DataIntegrityViolationException("not null", notNullEx));

        assertThatThrownBy(() -> authService.registerUser(new RegisterRequest("alice@example.com", "LongPassword1234!")))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void loginUserShouldVerifyPasswordAndReturnUserAndToken() {
        UUID userId = UUID.randomUUID();
        String hash = passwordEncoder.encode("LongPassword1234!");
        User user = new User(userId, "alice@example.com", hash);

        when(userRepository.findByEmail("alice@example.com")).thenReturn(Optional.of(user));
        when(tokenService.createAccessToken(user)).thenReturn("signed-jwt-token");

        AuthService.LoginResult result = authService.loginUser(new LoginRequest("  ALICE@example.com ", "LongPassword1234!"));

        assertThat(result.accessToken()).isEqualTo("signed-jwt-token");
        assertThat(result.response().user().id()).isEqualTo(userId);
        assertThat(result.response().user().email()).isEqualTo("alice@example.com");
    }

    @Test
    void loginUserShouldRunDummyPasswordVerificationWhenUserDoesNotExist() {
        when(userRepository.findByEmail("missing@example.com")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> authService.loginUser(new LoginRequest("missing@example.com", "LongPassword1234!")))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid email or password");

        verify(passwordEncoder).matches(eq("LongPassword1234!"), anyString());
    }

    @Test
    void loginUserShouldThrowBadCredentialsWhenPasswordDoesNotMatch() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", passwordEncoder.encode("LongPassword1234!"));
        when(userRepository.findByEmail("alice@example.com")).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> authService.loginUser(new LoginRequest("alice@example.com", "WrongPassword123!")))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid email or password");
    }

    @Test
    void loginUserShouldRejectPasswordOver72BytesEvenWhenPrefixMatches() {
        UUID userId = UUID.randomUUID();
        String maxLengthPassword = "A".repeat(72);
        User user = new User(userId, "alice@example.com", passwordEncoder.encode(maxLengthPassword));
        when(userRepository.findByEmail("alice@example.com")).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> authService.loginUser(new LoginRequest("alice@example.com", maxLengthPassword + "extra")))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid email or password");
    }

    @Test
    void logoutUserShouldIncrementTokenVersionForUser() {
        UUID userId = UUID.randomUUID();
        when(userRepository.incrementTokenVersionById(userId)).thenReturn(1);

        authService.logoutUser(userId);

        verify(userRepository).incrementTokenVersionById(userId);
    }

    @Test
    void logoutUserShouldDoNothingWhenUserIdIsNull() {
        authService.logoutUser(null);

        verify(userRepository, never()).incrementTokenVersionById(any());
    }
}
