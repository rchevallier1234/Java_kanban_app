var useState = React.useState;
var useEffect = React.useEffect;
var Card = ReactBootstrap.Card;
var Button = ReactBootstrap.Button;
var Form = ReactBootstrap.Form;
var Alert = ReactBootstrap.Alert;

function ProfileModal(props) {
    var onClose = props.onClose;
    var onUpdated = props.onUpdated;
    var currentEmail = props.currentEmail;

    var displayNameState = useState('');
    var displayName = displayNameState[0];
    var setDisplayName = displayNameState[1];

    var emailState = useState(
        currentEmail || '',
    );
    var email = emailState[0];
    var setEmail = emailState[1];

    var currentPasswordState = useState('');
    var currentPassword =
        currentPasswordState[0];
    var setCurrentPassword =
        currentPasswordState[1];

    var newPasswordState = useState('');
    var newPassword = newPasswordState[0];
    var setNewPassword =
        newPasswordState[1];

    var confirmPasswordState = useState('');
    var confirmPassword =
        confirmPasswordState[0];
    var setConfirmPassword =
        confirmPasswordState[1];

    var deletePasswordState = useState('');
    var deletePassword =
        deletePasswordState[0];
    var setDeletePassword =
        deletePasswordState[1];

    var errorState = useState(null);
    var error = errorState[0];
    var setError = errorState[1];

    var successState = useState(null);
    var success = successState[0];
    var setSuccess = successState[1];

    var loadingState = useState(true);
    var loading = loadingState[0];
    var setLoading = loadingState[1];

    var submittingState = useState(false);
    var submitting = submittingState[0];
    var setSubmitting =
        submittingState[1];

    var passwordSubmittingState =
        useState(false);
    var passwordSubmitting =
        passwordSubmittingState[0];
    var setPasswordSubmitting =
        passwordSubmittingState[1];

    var deletingState = useState(false);
    var deleting = deletingState[0];
    var setDeleting = deletingState[1];

    useEffect(function () {
        fetch(
            window.APP_CONFIG.API_BASE_URL +
                '/profile',
            {
                method: 'GET',
                credentials: 'include',
            },
        )
            .then(function (response) {
                return response
                    .json()
                    .catch(function () {
                        return {};
                    })
                    .then(function (data) {
                        return {
                            response: response,
                            data: data,
                        };
                    });
            })
            .then(function (result) {
                if (!result.response.ok) {
                    throw new Error(
                        result.data.error ||
                        'Impossible de charger le profil',
                    );
                }

                var user =
                    result.data.user ||
                    result.data;

                setDisplayName(
                    user.displayName || '',
                );

                setEmail(user.email || '');
            })
            .catch(function (requestError) {
                setError(requestError.message);
            })
            .finally(function () {
                setLoading(false);
            });
    }, []);

    useEffect(function () {
        if (currentEmail) {
            setEmail(currentEmail);
        }
    }, [currentEmail]);

    function handleProfileSubmit(event) {
        event.preventDefault();

        setError(null);
        setSuccess(null);
        setSubmitting(true);

        fetch(
            window.APP_CONFIG.API_BASE_URL +
                '/profile',
            {
                method: 'PATCH',
                credentials: 'include',
                headers: {
                    'Content-Type':
                        'application/json',
                },
                body: JSON.stringify({
                    displayName:
                        displayName.trim(),
                    email: email.trim(),
                }),
            },
        )
            .then(function (response) {
                return response
                    .json()
                    .catch(function () {
                        return {};
                    })
                    .then(function (data) {
                        return {
                            response: response,
                            data: data,
                        };
                    });
            })
            .then(function (result) {
                if (!result.response.ok) {
                    throw new Error(
                        result.data.error ||
                        'Impossible de mettre à jour le profil',
                    );
                }

                var user =
                    result.data.user ||
                    result.data;

                setDisplayName(
                    user.displayName || '',
                );

                setEmail(user.email || '');
                setSuccess(
                    'Profil mis à jour avec succès.',
                );

                if (onUpdated) {
                    onUpdated(user);
                }
            })
            .catch(function (requestError) {
                setError(requestError.message);
            })
            .finally(function () {
                setSubmitting(false);
            });
    }

    function handlePasswordSubmit(event) {
        event.preventDefault();

        setError(null);
        setSuccess(null);

        if (
            newPassword !== confirmPassword
        ) {
            setError(
                'Les nouveaux mots de passe ne correspondent pas.',
            );

            return;
        }

        if (newPassword.length < 12) {
            setError(
                'Le nouveau mot de passe doit contenir au moins 12 caractères.',
            );

            return;
        }

        setPasswordSubmitting(true);

        fetch(
            window.APP_CONFIG.API_BASE_URL +
                '/profile/password',
            {
                method: 'PATCH',
                credentials: 'include',
                headers: {
                    'Content-Type':
                        'application/json',
                },
                body: JSON.stringify({
                    currentPassword:
                        currentPassword,
                    newPassword:
                        newPassword,
                }),
            },
        )
            .then(function (response) {
                if (response.ok) {
                    return {};
                }

                return response
                    .json()
                    .catch(function () {
                        return {};
                    })
                    .then(function (data) {
                        throw new Error(
                            data.error ||
                            'Impossible de modifier le mot de passe',
                        );
                    });
            })
            .then(function () {
                setCurrentPassword('');
                setNewPassword('');
                setConfirmPassword('');

                setSuccess(
                    'Mot de passe modifié avec succès.',
                );
            })
            .catch(function (requestError) {
                setError(requestError.message);
            })
            .finally(function () {
                setPasswordSubmitting(false);
            });
    }

    function handleExport() {
        setError(null);
        setSuccess(null);

        fetch(
            window.APP_CONFIG.API_BASE_URL +
                '/profile/export',
            {
                method: 'GET',
                credentials: 'include',
            },
        )
            .then(function (response) {
                if (!response.ok) {
                    return response
                        .json()
                        .catch(function () {
                            return {};
                        })
                        .then(function (data) {
                            throw new Error(
                                data.error ||
                                'Impossible d’exporter les données',
                            );
                        });
                }

                return response.blob();
            })
            .then(function (file) {
                var url =
                    URL.createObjectURL(file);

                var link =
                    document.createElement('a');

                link.href = url;
                link.download =
                    'personal-data.json';

                document.body.appendChild(link);
                link.click();
                link.remove();

                URL.revokeObjectURL(url);

                setSuccess(
                    'Vos données ont été exportées.',
                );
            })
            .catch(function (requestError) {
                setError(requestError.message);
            });
    }

    function handleDeleteAccount() {
        setError(null);
        setSuccess(null);

        if (!deletePassword) {
            setError(
                'Votre mot de passe est requis pour supprimer le compte.',
            );

            return;
        }

        var confirmed = window.confirm(
            'Cette action supprimera définitivement votre compte et vos données. Continuer ?',
        );

        if (!confirmed) {
            return;
        }

        setDeleting(true);

        fetch(
            window.APP_CONFIG.API_BASE_URL +
                '/profile',
            {
                method: 'DELETE',
                credentials: 'include',
                headers: {
                    'Content-Type':
                        'application/json',
                },
                body: JSON.stringify({
                    password:
                        deletePassword,
                }),
            },
        )
            .then(function (response) {
                if (response.ok) {
                    window.location.replace('/');
                    return;
                }

                return response
                    .json()
                    .catch(function () {
                        return {};
                    })
                    .then(function (data) {
                        throw new Error(
                            data.error ||
                            'Impossible de supprimer le compte',
                        );
                    });
            })
            .catch(function (requestError) {
                setError(requestError.message);
                setDeleting(false);
            });
    }

    return (
        <div
            className="project-popup-backdrop"
            onClick={onClose}
        >
            <Card
                className="project-popup-card profile-popup-card p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="profile-modal-title"
                onClick={function (event) {
                    event.stopPropagation();
                }}
            >
                <div className="profile-popup-header d-flex justify-content-between align-items-center">
                    <h2 id="profile-modal-title" className="h6 font-weight-bold m-0">
                        Mon profil
                    </h2>

                    <Button
                        size="sm"
                        variant="link"
                        className="p-0 text-muted"
                        aria-label="Fermer le profil"
                        onClick={onClose}
                    >
                        <i className="fas fa-times" aria-hidden="true"></i>
                    </Button>
                </div>

                {error && (
                    <Alert
                        variant="danger"
                        className="py-2 small"
                        role="alert"
                    >
                        {error}
                    </Alert>
                )}

                {success && (
                    <Alert
                        variant="success"
                        className="py-2 small"
                        role="alert"
                    >
                        {success}
                    </Alert>
                )}

                {loading ? (
                    <p className="text-muted small">
                        Chargement du profil...
                    </p>
                ) : (
                    <div>
                        {error && (
                            <Alert
                                variant="danger"
                                className="py-2 small"
                            >
                                {error}
                            </Alert>
                        )}

                        {success && (
                            <Alert
                                variant="success"
                                className="py-2 small"
                            >
                                {success}
                            </Alert>
                        )}

                        <div className="profile-popup-grid">
                            <section className="profile-popup-section">
                                <Form onSubmit={handleProfileSubmit}>
                                    <h6 className="font-weight-bold">
                                        Informations du profil
                                    </h6>

                                    <Form.Group className="mb-3" controlId="profile-display-name">
                                        <Form.Label className="small font-weight-bold">
                                            Nom affiché
                                        </Form.Label>

                                        <Form.Control
                                            type="text"
                                            maxLength={100}
                                            value={displayName}
                                            placeholder="Votre nom"
                                            onChange={function (event) {
                                                setDisplayName(
                                                    event.target.value,
                                                );
                                            }}
                                        />
                                    </Form.Group>

                                    <Form.Group className="mb-3" controlId="profile-email">
                                        <Form.Label className="small font-weight-bold">
                                            Adresse e-mail
                                        </Form.Label>

                                        <Form.Control
                                            type="email"
                                            required
                                            value={email}
                                            placeholder="nom@exemple.com"
                                            onChange={function (event) {
                                                setEmail(
                                                    event.target.value,
                                                );
                                            }}
                                        />
                                    </Form.Group>

                                    <div className="d-flex justify-content-end">
                                        <Button
                                            variant="primary"
                                            className="project-popup-submit"
                                            type="submit"
                                            disabled={submitting}
                                        >
                                            {submitting
                                                ? 'Enregistrement...'
                                                : 'Enregistrer le profil'}
                                        </Button>
                                    </div>
                                </Form>
                            </section>

                            <section className="profile-popup-section">
                                <Form onSubmit={handlePasswordSubmit}>
                                    <h6 className="font-weight-bold">
                                        Modifier le mot de passe
                                    </h6>

                                    <Form.Group className="mb-3" controlId="profile-current-password">
                                        <Form.Label className="small font-weight-bold">
                                            Mot de passe actuel
                                        </Form.Label>

                                        <Form.Control
                                            type="password"
                                            required
                                            value={currentPassword}
                                            onChange={function (event) {
                                                setCurrentPassword(
                                                    event.target.value,
                                                );
                                            }}
                                        />
                                    </Form.Group>

                                    <Form.Group className="mb-3" controlId="profile-new-password">
                                        <Form.Label className="small font-weight-bold">
                                            Nouveau mot de passe
                                        </Form.Label>

                                        <Form.Control
                                            type="password"
                                            required
                                            minLength={12}
                                            value={newPassword}
                                            onChange={function (event) {
                                                setNewPassword(
                                                    event.target.value,
                                                );
                                            }}
                                        />
                                    </Form.Group>

                                    <Form.Group className="mb-3" controlId="profile-confirm-password">
                                        <Form.Label className="small font-weight-bold">
                                            Confirmer le mot de passe
                                        </Form.Label>

                                        <Form.Control
                                            type="password"
                                            required
                                            value={confirmPassword}
                                            onChange={function (event) {
                                                setConfirmPassword(
                                                    event.target.value,
                                                );
                                            }}
                                        />
                                    </Form.Group>

                                    <div className="d-flex justify-content-end">
                                        <Button
                                            variant="primary"
                                            className="project-popup-submit"
                                            type="submit"
                                            disabled={passwordSubmitting}
                                        >
                                            {passwordSubmitting
                                                ? 'Modification...'
                                                : 'Modifier le mot de passe'}
                                        </Button>
                                    </div>
                                </Form>
                            </section>
                        </div>

                        <div className="profile-popup-footer">
                            <section className="profile-popup-section">
                                <h6 className="font-weight-bold">
                                    Mes données
                                </h6>

                                <p className="text-muted small">
                                    Téléchargez une copie de vos données
                                    personnelles au format JSON.
                                </p>

                                <Button
                                    variant="outline-primary"
                                    type="button"
                                    onClick={handleExport}
                                >
                                    Exporter mes données
                                </Button>
                            </section>

                            <section className="profile-popup-section profile-popup-danger">
                                <h6 className="font-weight-bold text-danger">
                                    Supprimer le compte
                                </h6>

                                <p className="text-muted small">
                                    Cette action est définitive.
                                </p>

                                <Form.Group className="mb-3" controlId="profile-delete-password">
                                    <Form.Label className="small font-weight-bold">
                                        Mot de passe
                                    </Form.Label>

                                    <Form.Control
                                        type="password"
                                        value={deletePassword}
                                        placeholder="Confirmer avec votre mot de passe"
                                        onChange={function (event) {
                                            setDeletePassword(
                                                event.target.value,
                                            );
                                        }}
                                    />
                                </Form.Group>

                                <div className="d-flex justify-content-end">
                                    <Button
                                        variant="danger"
                                        type="button"
                                        disabled={
                                            deleting ||
                                            !deletePassword
                                        }
                                        onClick={handleDeleteAccount}
                                    >
                                        {deleting
                                            ? 'Suppression...'
                                            : 'Supprimer mon compte'}
                                    </Button>
                                </div>
                            </section>
                        </div>

                        <div className="d-flex justify-content-end mt-4">
                            <Button
                                variant="outline-secondary"
                                type="button"
                                onClick={onClose}
                            >
                                Fermer
                            </Button>
                        </div>
                    </div>
                )}
            </Card>
        </div>
    );
}