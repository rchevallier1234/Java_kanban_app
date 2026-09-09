import {
    getCurrentSession,
    login,
} from '../api/authApi.js';

const form = document.getElementById('login-form');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const emailError = document.getElementById('email-error');
const passwordError = document.getElementById('password-error');
const formError = document.getElementById('form-error');
const loginButton = document.getElementById('login-button');
const loginLabel = document.getElementById('login-label');
const loginLoader = document.getElementById('login-loader');
const passwordToggle =
    document.getElementById('password-toggle');

function clearErrors() {
    emailError.textContent = '';
    passwordError.textContent = '';
    formError.textContent = '';
    formError.hidden = true;

    emailInput.removeAttribute('aria-invalid');
    passwordInput.removeAttribute('aria-invalid');
}

function setLoading(loading) {
    loginButton.disabled = loading;
    loginLabel.hidden = loading;
    loginLoader.hidden = !loading;
}

function validateForm(email, password) {
    let valid = true;

    if (!email) {
        emailError.textContent = 'Email is required';
        emailInput.setAttribute('aria-invalid', 'true');
        valid = false;
    } else if (!emailInput.validity.valid) {
        emailError.textContent =
            'Enter a valid email address';
        emailInput.setAttribute('aria-invalid', 'true');
        valid = false;
    }

    if (!password) {
        passwordError.textContent = 'Password is required';
        passwordInput.setAttribute('aria-invalid', 'true');
        valid = false;
    }

    return valid;
}

async function handleSubmit(event) {
    event.preventDefault();
    clearErrors();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!validateForm(email, password)) {
        return;
    }

    setLoading(true);

    try {
        await login(email, password);
        window.location.replace('/index.html');
    } catch (error) {
        if (error.status === 401) {
            formError.textContent =
                'Incorrect email or password';
        } else {
            formError.textContent =
                'Unable to sign in. Please try again.';
        }

        formError.hidden = false;
    } finally {
        setLoading(false);
    }
}

function togglePasswordVisibility() {
    const hidden = passwordInput.type === 'password';

    passwordInput.type = hidden ? 'text' : 'password';
    passwordToggle.textContent = hidden ? 'Hide' : 'Show';

    passwordToggle.setAttribute(
        'aria-label',
        hidden ? 'Hide password' : 'Show password',
    );
}

async function redirectAuthenticatedUser() {
    try {
        await getCurrentSession();
        window.location.replace('/index.html');
    } catch {
        return;
    }
}

form.addEventListener('submit', handleSubmit);
passwordToggle.addEventListener(
    'click',
    togglePasswordVisibility,
);

redirectAuthenticatedUser();