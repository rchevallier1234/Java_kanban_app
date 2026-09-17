var useState = React.useState;
var useEffect = React.useEffect;
var Container = ReactBootstrap.Container;
var Row = ReactBootstrap.Row;
var Col = ReactBootstrap.Col;
var Button = ReactBootstrap.Button;
var Spinner = ReactBootstrap.Spinner;

function App() {
    var _useState = useState('');
    var userId = _useState[0];
    var setUserId = _useState[1];
    var _useState2 = useState('');
    var userEmail = _useState2[0];
    var setUserEmail = _useState2[1];
    var _useState3 = useState(true);
    var sessionLoading = _useState3[0];
    var setSessionLoading = _useState3[1];

    useEffect(() => {
        apiFetch('/auth/me')
            .then(response => response.json())
            .then(data => {
                const user = data.user || data;

                setUserId(user.id || user.userId || '');
                setUserEmail(user.email || '');
            })
            .catch(error => {
                if (error.message !== 'Authentication required') {
                    window.location.replace('/login.html');
                }
            })
            .finally(() => {
                setSessionLoading(false);
            });
    }, []);

    useEffect(() => {
        if (!sessionLoading) {
            initThemeToggle('theme-toggle');
        }
    }, [sessionLoading]);

    var handleUserAuthenticated = function (user) {
        setUserId(user.id || user.userId || '');
        setUserEmail(user.email || '');
    };

    var handleLogout = async function () {
        try {
            await fetch(`${API_BASE}/auth/logout`, {
                method: 'POST',
                credentials: 'include',
            });
        } finally {
            setUserId('');
            setUserEmail('');
            window.location.replace('/');
        }
    };

    if (sessionLoading) {
        return (
            <div className="text-center py-5">
                <Spinner animation="border" />
            </div>
        );
    }

    return (
        <div>
            <header className="app-header d-flex justify-content-between align-items-center">
                <div>
                    <h4 className="m-0 font-weight-bold text-primary">
                        <i className="fas fa-columns mr-2"></i>Kanban Projects
                    </h4>
                </div>
                <div className="d-flex align-items-center">
                    <button id="theme-toggle" type="button" className="theme-toggle mr-3"></button>

                    {userId ? (
                        <div className="d-flex align-items-center">
                            <span className="user-badge mr-3">
                                <i className="fas fa-user mr-1"></i> {userEmail || userId.slice(0, 8)}
                            </span>
                            <Button size="sm" variant="outline-danger" onClick={handleLogout}>
                                <i className="fas fa-sign-out-alt mr-1"></i> Déconnexion
                            </Button>
                        </div>
                    ) : (
                        <span className="text-muted small">Non connecté</span>
                    )}
                </div>
            </header>

            <Container fluid className="px-4">
                {!userId ? (
                    <Row className="justify-content-center mt-4">
                        <Col md={5}>
                            <AuthCard onAuthenticated={handleUserAuthenticated} />
                        </Col>
                    </Row>
                ) : (
                    <ProjectsView userId={userId} />
                )}
            </Container>
        </div>
    );
}
ReactDOM.render(
    <App />,
    document.getElementById('root'),
);
