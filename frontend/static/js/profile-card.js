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

    var _useState = useState(currentEmail || '');
    var email = _useState[0];
    var setEmail = _useState[1];
    var _useState2 = useState('');
    var password = _useState2[0];
    var setPassword = _useState2[1];
    var _useState3 = useState('');
    var confirmPassword = _useState3[0];
    var setConfirmPassword = _useState3[1];
    var _useState4 = useState(null);
    var error = _useState4[0];
    var setError = _useState4[1];
    var _useState5 = useState(null);
    var success = _useState5[0];
    var setSuccess = _useState5[1];
    var _useState6 = useState(false);
    var submitting = _useState6[0];
    var setSubmitting = _useState6[1];

    useEffect(function () {
        setEmail(currentEmail || '');
    }, [currentEmail]);

    function handleSubmit(e) {
        e.preventDefault();
        setError(null);
        setSuccess(null);

        if (password && password !== confirmPassword) {
            setError('Les mots de passe ne correspondent pas.');
            return;
        }

        var payload = { email: email.trim() };

        if (password) {
            payload.password = password;
        }

        setSubmitting(true);

        apiFetch('/auth/me', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        })
            .then(function (res) {
                return res.json().catch(function () { return {}; }).then(function (data) {
                    return { res: res, data: data };
                });
            })
            .then(function (_ref) {
                var res = _ref.res;
                var data = _ref.data;

                if (!res.ok) {
                    throw new Error(data.error || 'Impossible de mettre à jour le profil');
                }

                setPassword('');
                setConfirmPassword('');
                setSuccess('Profil mis à jour avec succès.');

                if (onUpdated) {
                    onUpdated(data.user || data);
                }
            })
            .catch(function (err) {
                setError(err.message);
            })
            .finally(function () {
                setSubmitting(false);
            });
    }

    return (
        <div className="project-popup-backdrop" onClick={onClose}>
            <Card className="project-popup-card p-4" onClick={function (e) { return e.stopPropagation(); }}>
                <div className="d-flex justify-content-between align-items-center mb-3">
                    <h6 className="font-weight-bold m-0">Mon profil</h6>
                    <Button
                        size="sm"
                        variant="link"
                        className="p-0 text-muted"
                        onClick={onClose}
                    >
                        <i className="fas fa-times"></i>
                    </Button>
                </div>

                {error && <Alert variant="danger" className="py-2 small">{error}</Alert>}
                {success && <Alert variant="success" className="py-2 small">{success}</Alert>}

                <Form onSubmit={handleSubmit}>
                    <Form.Group className="mb-3">
                        <Form.Label className="small font-weight-bold">Nom d'utilisateur (email)</Form.Label>
                        <Form.Control
                            type="email"
                            required
                            value={email}
                            placeholder="nom@exemple.com"
                            onChange={function (e) { return setEmail(e.target.value); }}
                        />
                    </Form.Group>
                    <Form.Group className="mb-3">
                        <Form.Label className="small font-weight-bold">Nouveau mot de passe</Form.Label>
                        <Form.Control
                            type="password"
                            value={password}
                            placeholder="Laisser vide pour ne pas changer"
                            onChange={function (e) { return setPassword(e.target.value); }}
                        />
                    </Form.Group>
                    <Form.Group className="mb-3">
                        <Form.Label className="small font-weight-bold">Confirmer le mot de passe</Form.Label>
                        <Form.Control
                            type="password"
                            value={confirmPassword}
                            placeholder="Confirmer le nouveau mot de passe"
                            disabled={!password}
                            onChange={function (e) { return setConfirmPassword(e.target.value); }}
                        />
                    </Form.Group>

                    <div className="d-flex justify-content-end gap-2 project-popup-actions">
                        <Button variant="outline-secondary" type="button" onClick={onClose}>
                            Annuler
                        </Button>
                        <Button variant="primary" className="project-popup-submit" type="submit" disabled={submitting}>
                            {submitting ? 'Enregistrement...' : 'Enregistrer'}
                        </Button>
                    </div>
                </Form>
            </Card>
        </div>
    );
}
