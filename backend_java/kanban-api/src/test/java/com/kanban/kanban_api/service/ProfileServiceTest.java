package com.kanban.kanban_api.service;

import com.kanban.kanban_api.exception.EmailAlreadyExistsException;
import com.kanban.kanban_api.exception.InvalidPasswordException;
import com.kanban.kanban_api.exception.UserNotFoundException;
import com.kanban.kanban_api.mapper.ProfileMapper;
import com.kanban.kanban_api.model.dto.ChangePasswordRequest;
import com.kanban.kanban_api.model.dto.DeleteAccountRequest;
import com.kanban.kanban_api.model.dto.ProfileExportResponse;
import com.kanban.kanban_api.model.dto.ProfileResponse;
import com.kanban.kanban_api.model.dto.UpdateProfileRequest;
import com.kanban.kanban_api.model.entity.User;
import com.kanban.kanban_api.repository.UserRepository;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ProfileServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private TokenService tokenService;

    @Mock
    private ProjectService projectService;

    private PasswordEncoder passwordEncoder;
    private ProfileService profileService;

    @BeforeEach
    void setUp() {
        passwordEncoder = new BCryptPasswordEncoder();
        profileService = new ProfileService(
                userRepository,
                passwordEncoder,
                tokenService,
                new ProfileMapper(),
                projectService
        );
    }

    @Test
    void getProfileShouldReturnMappedProfile() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed");
        user.setDisplayName("Alice");
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));

        ProfileResponse result = profileService.getProfile(userId);

        assertThat(result.user().id()).isEqualTo(userId);
        assertThat(result.user().displayName()).isEqualTo("Alice");
        assertThat(result.user().email()).isEqualTo("alice@example.com");
    }

    @Test
    void getProfileShouldThrowWhenUserDoesNotExist() {
        UUID userId = UUID.randomUUID();
        when(userRepository.findById(userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> profileService.getProfile(userId))
                .isInstanceOf(UserNotFoundException.class)
                .hasMessage("User not found");
    }

    @Test
    void updateProfileShouldNormalizeEmailAndDisplayNameAndPersist() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed");
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(userRepository.existsByEmailAndIdNot("marie@example.com", userId)).thenReturn(false);
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ProfileResponse result = profileService.updateProfile(
                userId,
                new UpdateProfileRequest("  Marie Dupont  ", "  Marie@Example.COM ")
        );

        assertThat(result.user().email()).isEqualTo("marie@example.com");
        assertThat(result.user().displayName()).isEqualTo("Marie Dupont");
        verify(userRepository).saveAndFlush(user);
    }

    @Test
    void updateProfileShouldClearDisplayNameWhenBlank() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed");
        user.setDisplayName("Alice");
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(userRepository.existsByEmailAndIdNot("alice@example.com", userId)).thenReturn(false);
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ProfileResponse result = profileService.updateProfile(
                userId,
                new UpdateProfileRequest("   ", "alice@example.com")
        );

        assertThat(result.user().displayName()).isNull();
        assertThat(result.user().email()).isEqualTo("alice@example.com");
    }

    @Test
    void updateProfileShouldThrowConflictWhenEmailBelongsToAnotherUser() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed");
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(userRepository.existsByEmailAndIdNot("taken@example.com", userId)).thenReturn(true);

        assertThatThrownBy(() -> profileService.updateProfile(
                userId,
                new UpdateProfileRequest("Alice", "taken@example.com")
        ))
                .isInstanceOf(EmailAlreadyExistsException.class)
                .hasMessage("This email address is already used");

        verify(userRepository, never()).saveAndFlush(any());
    }

    @Test
    void updateProfileShouldTranslateDuplicateConstraintViolationToConflict() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed");
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(userRepository.existsByEmailAndIdNot("taken@example.com", userId)).thenReturn(false);
        ConstraintViolationException hibernateEx = new ConstraintViolationException(
                "duplicate key value violates unique constraint",
                new SQLException("duplicate key", "23505"),
                "idx_users_email_lower"
        );
        when(userRepository.saveAndFlush(any(User.class)))
                .thenThrow(new DataIntegrityViolationException("duplicate", hibernateEx));

        assertThatThrownBy(() -> profileService.updateProfile(
                userId,
                new UpdateProfileRequest("Alice", "taken@example.com")
        ))
                .isInstanceOf(EmailAlreadyExistsException.class)
                .hasMessage("This email address is already used");
    }

    @Test
    void updateProfileShouldRethrowNonEmailDataIntegrityViolation() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed");
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(userRepository.existsByEmailAndIdNot("new@example.com", userId)).thenReturn(false);
        ConstraintViolationException otherEx = new ConstraintViolationException(
                "check violation",
                new SQLException("check violation", "23514"),
                "other_constraint"
        );
        when(userRepository.saveAndFlush(any(User.class)))
                .thenThrow(new DataIntegrityViolationException("check", otherEx));

        assertThatThrownBy(() -> profileService.updateProfile(
                userId,
                new UpdateProfileRequest("Alice", "new@example.com")
        ))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void changePasswordShouldVerifyCurrentPasswordIncrementTokenVersionAndReturnFreshToken() {
        UUID userId = UUID.randomUUID();
        String originalHash = passwordEncoder.encode("OldPassword1234!");
        User user = new User(userId, "alice@example.com", originalHash);
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(userRepository.saveAndFlush(user)).thenReturn(user);
        when(tokenService.createAccessToken(user)).thenReturn("refreshed-jwt-token");

        String refreshedToken = profileService.changePassword(
                userId,
                new ChangePasswordRequest("OldPassword1234!", "NewPassword5678!")
        );

        assertThat(refreshedToken).isEqualTo("refreshed-jwt-token");
        assertThat(user.getPasswordHash()).isNotEqualTo(originalHash);
        assertThat(user.getTokenVersion()).isEqualTo(1L);
        assertThat(passwordEncoder.matches("NewPassword5678!", user.getPasswordHash())).isTrue();
        verify(userRepository).saveAndFlush(user);
        verify(tokenService).createAccessToken(user);
    }

    @Test
    void changePasswordShouldThrowWhenCurrentPasswordDoesNotMatch() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", passwordEncoder.encode("OldPassword1234!"));
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> profileService.changePassword(
                userId,
                new ChangePasswordRequest("WrongPassword!", "NewPassword5678!")
        ))
                .isInstanceOf(InvalidPasswordException.class)
                .hasMessage("Current password is incorrect");

        verify(userRepository, never()).saveAndFlush(any());
    }

    @Test
    void changePasswordShouldRejectCurrentPasswordOver72BytesEvenWhenPrefixMatches() {
        UUID userId = UUID.randomUUID();
        String maxLengthPassword = "A".repeat(72);
        User user = new User(userId, "alice@example.com", passwordEncoder.encode(maxLengthPassword));
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> profileService.changePassword(
                userId,
                new ChangePasswordRequest(maxLengthPassword + "extra", "NewPassword5678!")
        ))
                .isInstanceOf(InvalidPasswordException.class)
                .hasMessage("Current password is incorrect");

        verify(userRepository, never()).saveAndFlush(any());
    }

    @Test
    void exportUserDataShouldReturnTimestampProfileAndProjectsList() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", "hashed");
        user.setDisplayName("Alice");
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(projectService.getProjectsWithDetails(userId)).thenReturn(List.of());

        ProfileExportResponse result = profileService.exportUserData(userId);

        assertThat(result.exportedAt()).isNotNull();
        assertThat(result.profile().id()).isEqualTo(userId);
        assertThat(result.profile().displayName()).isEqualTo("Alice");
        assertThat(result.profile().email()).isEqualTo("alice@example.com");
        assertThat(result.projects()).isEmpty();
    }

    @Test
    void deleteAccountShouldVerifyPasswordAndDeleteUser() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", passwordEncoder.encode("SecretPassword123!"));
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));

        profileService.deleteAccount(userId, new DeleteAccountRequest("SecretPassword123!"));

        verify(userRepository).delete(user);
        verify(userRepository).flush();
    }

    @Test
    void deleteAccountShouldThrowWhenPasswordIsIncorrect() {
        UUID userId = UUID.randomUUID();
        User user = new User(userId, "alice@example.com", passwordEncoder.encode("SecretPassword123!"));
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));

        assertThatThrownBy(() -> profileService.deleteAccount(
                userId,
                new DeleteAccountRequest("WrongPassword!")
        ))
                .isInstanceOf(InvalidPasswordException.class)
                .hasMessage("Password is incorrect");

        verify(userRepository, never()).delete(any());
    }
}
