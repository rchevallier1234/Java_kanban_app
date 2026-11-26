package com.kanban.kanban_api.model.entity;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class UserTest {

    @Test
    void constructorShouldNormalizeEmail() {
        User user = new User("  Alice@Example.COM  ", "hashed-password");

        assertThat(user.getEmail()).isEqualTo("alice@example.com");
        assertThat(user.getPasswordHash()).isEqualTo("hashed-password");
        assertThat(user.getId()).isNull();
    }

    @Test
    void setEmailShouldNormalizeEmail() {
        User user = new User("alice@example.com", "hashed-password");

        user.setEmail("  Bob@Example.ORG ");

        assertThat(user.getEmail()).isEqualTo("bob@example.org");
    }

    @Test
    void constructorAndSettersShouldFailFastOnNullOrBlank() {
        assertThatThrownBy(() -> new User(null, "hashed-password"))
                .isInstanceOf(NullPointerException.class)
                .hasMessage("email must not be null");

        assertThatThrownBy(() -> new User("   ", "hashed-password"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("email must not be blank");

        assertThatThrownBy(() -> new User("alice@example.com", null))
                .isInstanceOf(NullPointerException.class)
                .hasMessage("passwordHash must not be null");

        User user = new User("alice@example.com", "hashed-password");
        assertThatThrownBy(() -> user.setEmail(null))
                .isInstanceOf(NullPointerException.class)
                .hasMessage("email must not be null");
        assertThatThrownBy(() -> user.setPasswordHash(null))
                .isInstanceOf(NullPointerException.class)
                .hasMessage("passwordHash must not be null");
    }

    @Test
    void setDisplayNameShouldTrimNormalizeBlankToNullAndEnforceMaxLength() {
        User user = new User("alice@example.com", "hashed-password");

        user.setDisplayName("  Alice Dupont  ");
        assertThat(user.getDisplayName()).isEqualTo("Alice Dupont");

        user.setDisplayName("   ");
        assertThat(user.getDisplayName()).isNull();

        user.setDisplayName(null);
        assertThat(user.getDisplayName()).isNull();

        assertThatThrownBy(() -> user.setDisplayName("a".repeat(101)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Display name must not exceed 100 characters");
    }

    @Test
    void tokenVersionShouldDefaultToZeroAndIncrement() {
        User user = new User("alice@example.com", "hashed-password");

        assertThat(user.getTokenVersion()).isZero();
        user.incrementTokenVersion();
        assertThat(user.getTokenVersion()).isEqualTo(1L);
    }
}
