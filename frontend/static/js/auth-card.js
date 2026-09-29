var useState = React.useState;
var Card = ReactBootstrap.Card;
var Button = ReactBootstrap.Button;
var Form = ReactBootstrap.Form;
var Alert = ReactBootstrap.Alert;
var Spinner = ReactBootstrap.Spinner;

function AuthCard(props) {
    var onAuthenticated = props.onAuthenticated;
    var _useState = useState('login');
    var mode = _useState[0];
    var setMode = _useState[1];
    var _useState2 = useState('');
    var email = _useState2[0];
    var setEmail = _useState2[1];
    var _useState3 = useState('');
    var password = _useState3[0];
    var setPassword = _useState3[1];
    var _useState4 = useState(null);
    var error = _useState4[0];
    var setError = _useState4[1];
    var _useState5 = useState(false);
    var loading = _useState5[0];
    var setLoading = _useState5[1];

    function handleSubmit(e) {
        e.preventDefault();
        setError(null);
        setLoading(true);

        var endpoint = mode === 'register' ? '/auth/register' : '/auth/login';

        fetch(`${API_BASE}${endpoint}`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: email.trim(),
                password: password,
            }),
        })
            .then(function (res) {
                return res.json().then(function (data) {
                    return { res: res, data: data };
                });
            })
            .then(function (_ref) {
                var res = _ref.res;
                var data = _ref.data;

                if (!res.ok) {
                    throw new Error(data.error || (mode === 'register' ? 'Erreur lors de la création du compte' : 'Erreur de connexion'));
                }

                if (mode === 'register') {
                    setMode('login');
                    setPassword('');
                    return;
                }

                onAuthenticated(data.user || data);
            })
            .catch(function (err) {
                setError(err.message);
            })
            .finally(function () {
                setLoading(false);
            });
    }

    return (
        <Card className="p-4 shadow-sm">
            <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="font-weight-bold m-0">Authentification</h5>
                <div className="btn-group btn-group-sm">
                    <Button
                        size="sm"
                        variant={mode === 'login' ? 'primary' : 'outline-primary'}
                        onClick={function () { setMode('login'); setError(null); }}
                    >
                        Connexion
                    </Button>
                    <Button
                        size="sm"
                        variant={mode === 'register' ? 'primary' : 'outline-primary'}
                        onClick={function () { setMode('register'); setError(null); }}
                    >
                        Inscription
                    </Button>
                </div>
            </div>

            <p className="text-muted small">
                {mode === 'login'
                    ? 'Connectez-vous pour accéder à vos projets et à votre tableau.'
                    : 'Créez un compte pour commencer à organiser vos tâches.'}
            </p>

            {error && <Alert variant="danger" className="py-2 small">{error}</Alert>}

            <Form onSubmit={handleSubmit} noValidate>
                <Form.Group className="mb-2" controlId="auth-card-email">
                    <Form.Label className="small font-weight-bold">Adresse e-mail</Form.Label>
                    <Form.Control
                        type="email"
                        required
                        value={email}
                        placeholder="nom@exemple.com"
                        onChange={function (e) { return setEmail(e.target.value); }}
                    />
                </Form.Group>
                <Form.Group className="mb-3" controlId="auth-card-password">
                    <Form.Label className="small font-weight-bold">Mot de passe</Form.Label>
                    <Form.Control
                        type="password"
                        required
                        value={password}
                        placeholder="Votre mot de passe"
                        onChange={function (e) { return setPassword(e.target.value); }}
                    />
                </Form.Group>

                <div className="text-right mt-3">
                    <Button variant="primary" type="submit" disabled={loading}>
                        {loading ? <Spinner animation="border" size="sm" /> : (mode === 'login' ? 'Se connecter' : "S'inscrire")}
                    </Button>
                </div>
            </Form>
        </Card>
    );
}