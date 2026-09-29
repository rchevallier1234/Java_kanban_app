var useState = React.useState;
var useEffect = React.useEffect;
var Container = ReactBootstrap.Container;
var Row = ReactBootstrap.Row;
var Col = ReactBootstrap.Col;
var Button = ReactBootstrap.Button;
var Spinner = ReactBootstrap.Spinner;

function App() {
    var userIdState = useState('');
    var userId = userIdState[0];
    var setUserId = userIdState[1];

    var userEmailState = useState('');
    var userEmail = userEmailState[0];
    var setUserEmail = userEmailState[1];

    var displayNameState = useState('');
    var userDisplayName = displayNameState[0];
    var setUserDisplayName = displayNameState[1];

    var currentUserState = useState({});
    var currentUser = currentUserState[0];
    var setCurrentUser = currentUserState[1];

    var sessionLoadingState = useState(true);
    var sessionLoading = sessionLoadingState[0];
    var setSessionLoading = sessionLoadingState[1];

    var profileModalState = useState(false);
    var showProfileModal = profileModalState[0];
    var setShowProfileModal = profileModalState[1];

    useEffect(function () {
        fetch(
            window.APP_CONFIG.API_BASE_URL + '/profile',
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
                    var error = new Error(
                        result.data.error ||
                            'Authentication required',
                    );

                    error.status = result.response.status;

                    throw error;
                }

                var user =
                    result.data.user ||
                    result.data;

                setUserId(
                    user.id ||
                        user.userId ||
                        '',
                );

                setUserEmail(
                    user.email || '',
                );

                setUserDisplayName(
                    user.displayName || '',
                );

                setCurrentUser(user);
            })
            .catch(function (error) {
                setUserId('');
                setUserEmail('');
                setUserDisplayName('');
                setCurrentUser({});

                if (error.status === 401) {
                    window.location.replace(
                        '/login.html',
                    );

                    return;
                }

                console.error(
                    'Unable to load profile:',
                    error,
                );
            })
            .finally(function () {
                setSessionLoading(false);
            });
    }, []);

    useEffect(function () {
        if (
            !sessionLoading &&
            typeof initThemeToggle === 'function'
        ) {
            initThemeToggle('theme-toggle');
        }
    }, [sessionLoading]);

    function handleUserAuthenticated(user) {
        setUserId(
            user.id ||
                user.userId ||
                '',
        );

        setUserEmail(
            user.email || '',
        );

        setUserDisplayName(
            user.displayName || '',
        );

        setCurrentUser(user);
    }

    function handleProfileUpdated(user) {
        setUserId(
            user.id ||
                user.userId ||
                userId,
        );

        setUserEmail(
            user.email ||
                userEmail,
        );

        setUserDisplayName(
            user.displayName || '',
        );

        setCurrentUser(
            Object.assign(
                {},
                currentUser,
                user,
            ),
        );

        setShowProfileModal(false);
    }

    function handleProfileKeyDown(event) {
        if (
            event.key === 'Enter' ||
            event.key === ' '
        ) {
            event.preventDefault();
            setShowProfileModal(true);
        }
    }

    async function handleLogout() {
        try {
            await fetch(
                window.APP_CONFIG.API_BASE_URL +
                    '/auth/logout',
                {
                    method: 'POST',
                    credentials: 'include',
                },
            );
        } catch (error) {
            console.error(
                'Unable to log out:',
                error,
            );
        } finally {
            setUserId('');
            setUserEmail('');
            setUserDisplayName('');
            setCurrentUser({});

            window.location.replace('/');
        }
    }

    if (sessionLoading) {
        return (
            <div className="text-center py-5">
                <Spinner animation="border" />
            </div>
        );
    }

    return (
        <div>
            <header className="app-header d-flex justify-content-between align-items-center" role="banner">
                <div>
                    <h1 className="h4 m-0 font-weight-bold text-primary">
                        <i className="fas fa-columns mr-2" aria-hidden="true"></i>
                        Kanban Projects
                    </h1>
                </div>

                <div className="d-flex align-items-center">
                    <button
                        id="theme-toggle"
                        type="button"
                        className="theme-toggle mr-3"
                        aria-label="Basculer entre le mode clair et le mode sombre"
                    ></button>

                    {userId ? (
                        <div className="d-flex align-items-center">
                            <button
                                type="button"
                                className="user-badge mr-3 border-0"
                                aria-label="Ouvrir les paramètres du profil"
                                onClick={function () {
                                    setShowProfileModal(true);
                                }}
                            >
                                <i className="fas fa-user mr-1" aria-hidden="true"></i>

                                {userDisplayName ||
                                    userEmail ||
                                    userId.slice(0, 8)}
                            </button>

                            <Button
                                size="sm"
                                variant="outline-danger"
                                aria-label="Se déconnecter"
                                onClick={handleLogout}
                            >
                                <i className="fas fa-sign-out-alt mr-1" aria-hidden="true"></i>
                                Déconnexion
                            </Button>
                        </div>
                    ) : (
                        <span className="text-muted small">
                            Non connecté
                        </span>
                    )}
                </div>
            </header>

            <main id="main-content">
                <Container fluid className="px-4">
                    {!userId ? (
                        <Row className="justify-content-center mt-4">
                            <Col md={5}>
                                <AuthCard
                                    onAuthenticated={
                                        handleUserAuthenticated
                                    }
                                />
                            </Col>
                        </Row>
                    ) : (
                        <ProjectsView
                            userId={userId}
                            currentUser={currentUser}
                        />
                    )}
                </Container>
            </main>

            <footer className="text-center py-3 text-muted small" role="contentinfo">
                <a href="/accessibilite.html" className="text-muted">
                    Accessibilité : partiellement conforme (RGAA 4.1)
                </a>
            </footer>

            {showProfileModal && (
                <ProfileModal
                    currentEmail={userEmail}
                    currentDisplayName={
                        userDisplayName
                    }
                    onClose={function () {
                        setShowProfileModal(false);
                    }}
                    onUpdated={
                        handleProfileUpdated
                    }
                />
            )}
        </div>
    );
}

ReactDOM.render(
    <App />,
    document.getElementById('root'),
);