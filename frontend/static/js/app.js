const API_BASE = window.APP_CONFIG.API_BASE_URL;
const { useState, useEffect, useCallback } = React;
const { Container, Row, Col, Card, Button, Form, Alert, Badge, Spinner } = ReactBootstrap;

function apiFetch(path, options) {
    const requestOptions = options || {};

    return fetch(
        `${API_BASE}${path}`,
        Object.assign({}, requestOptions, {
            credentials: 'include',
        }),
    ).then(response => {
        if (response.status === 401) {
            window.location.replace('/login.html');
            throw new Error('Authentication required');
        }

        return response;
    });
}

function App() {
    const [userId, setUserId] = useState('');
    const [userEmail, setUserEmail] = useState('');
    const [sessionLoading, setSessionLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('projects');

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

    const handleUserAuthenticated = user => {
        setUserId(user.id || user.userId || '');
        setUserEmail(user.email || '');
    };

    const handleLogout = async () => {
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
                        <i className="fas fa-columns mr-2"></i>Kanban Projects & Todos
                    </h4>
                </div>
                <div>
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
                    <div>
                        <div className="d-flex mb-3 border-bottom pb-2">
                            <Button
                                variant={activeTab === 'projects' ? 'primary' : 'light'}
                                className="mr-2"
                                onClick={() => setActiveTab('projects')}
                            >
                                <i className="fas fa-project-diagram mr-2"></i> Projets Kanban (/api/projects)
                            </Button>
                            <Button
                                variant={activeTab === 'todos' ? 'primary' : 'light'}
                                onClick={() => setActiveTab('todos')}
                            >
                                <i className="fas fa-check-square mr-2"></i> Ancienne Todo List (/items)
                            </Button>
                        </div>

                        {activeTab === 'projects' ? (
                            <ProjectsView userId={userId} />
                        ) : (
                            <Row className="justify-content-center">
                                <Col md={6}>
                                    <TodoListCard />
                                </Col>
                            </Row>
                        )}
                    </div>
                )}
            </Container>
        </div>
    );
}

function AuthCard({ onAuthenticated }) {
    const [mode, setMode] = useState('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        setLoading(true);

        const endpoint = mode === 'register' ? '/auth/register' : '/auth/login';

        try {
            const res = await fetch(`${API_BASE}${endpoint}`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: email.trim(),
                    password,
                }),
            });
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.error || (mode === 'register' ? 'Erreur lors de la création du compte' : 'Erreur de connexion'));
            }

            if (mode === 'register') {
                setMode('login');
                setPassword('');
                return;
            }

            onAuthenticated(data.user || data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const fillDemo = () => {
        const rand = Math.floor(Math.random() * 10000);
        setEmail(`dev${rand}@epitech.eu`);
        setPassword('Password1234!');
        setMode('register');
    };

    return (
        <Card className="p-4 shadow-sm">
            <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="font-weight-bold m-0">Authentification</h5>
                <div className="btn-group btn-group-sm">
                    <Button
                        size="sm"
                        variant={mode === 'login' ? 'primary' : 'outline-primary'}
                        onClick={() => { setMode('login'); setError(null); }}
                    >
                        Connexion
                    </Button>
                    <Button
                        size="sm"
                        variant={mode === 'register' ? 'primary' : 'outline-primary'}
                        onClick={() => { setMode('register'); setError(null); }}
                    >
                        Inscription
                    </Button>
                </div>
            </div>

            <p className="text-muted small">
                {mode === 'login'
                    ? 'Connectez-vous pour retrouver vos projets et vos tâches.'
                    : 'Créez un nouveau compte pour démarrer un tableau Kanban.'}
            </p>

            {error && <Alert variant="danger" className="py-2 small">{error}</Alert>}

            <Form onSubmit={handleSubmit}>
                <Form.Group className="mb-2">
                    <Form.Label className="small font-weight-bold">Email</Form.Label>
                    <Form.Control
                        type="email"
                        required
                        value={email}
                        placeholder="nom@exemple.com"
                        onChange={(e) => setEmail(e.target.value)}
                    />
                </Form.Group>
                <Form.Group className="mb-3">
                    <Form.Label className="small font-weight-bold">
                        Mot de passe {mode === 'register' && '(12 car. min.)'}
                    </Form.Label>
                    <Form.Control
                        type="password"
                        required
                        value={password}
                        placeholder={mode === 'register' ? 'Ex: Password1234!' : 'Votre mot de passe'}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                </Form.Group>

                <div className="d-flex justify-content-between align-items-center mt-3">
                    <Button variant="link" size="sm" type="button" onClick={fillDemo} className="p-0">
                        Compte démo aléatoire
                    </Button>
                    <Button variant="primary" type="submit" disabled={loading}>
                        {loading ? (
                            <Spinner animation="border" size="sm" />
                        ) : mode === 'login' ? (
                            <span><i className="fas fa-sign-in-alt mr-1"></i> Se connecter</span>
                        ) : (
                            <span><i className="fas fa-user-plus mr-1"></i> S'inscrire</span>
                        )}
                    </Button>
                </div>
            </Form>
        </Card>
    );
}

function ProjectsView({ userId }) {
    const [projects, setProjects] = useState([]);
    const [selectedProjectId, setSelectedProjectId] = useState(null);
    const [selectedProject, setSelectedProject] = useState(null);
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [loading, setLoading] = useState(false);
    const [detailLoading, setDetailLoading] = useState(false);
    const [error, setError] = useState(null);

    const [taskTitle, setTaskTitle] = useState('');
    const [taskDescription, setTaskDescription] = useState('');
    const [taskColumnId, setTaskColumnId] = useState('');
    const [taskSubmitting, setTaskSubmitting] = useState(false);

    const fetchProjects = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await apiFetch('/api/projects');
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            setProjects(data);
            if (data.length > 0 && !selectedProjectId) {
                setSelectedProjectId(data[0].id);
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [userId, selectedProjectId]);

    const fetchProjectDetails = useCallback(async (projId) => {
        if (!projId) return;
        setDetailLoading(true);
        try {
            const res = await apiFetch(
                `/api/projects/${projId}`,
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            setSelectedProject(data);
        } catch (err) {
            console.error(err);
        } finally {
            setDetailLoading(false);
        }
    }, [userId]);

    useEffect(() => {
        fetchProjects();
    }, [fetchProjects]);

    useEffect(() => {
        if (selectedProjectId) {
            fetchProjectDetails(selectedProjectId);
        }
    }, [selectedProjectId, fetchProjectDetails]);

    const handleCreateProject = async (e) => {
        e.preventDefault();
        setError(null);
        try {
            const res = await apiFetch('/api/projects', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name,
                    description,
                }),
            });
            const created = await res.json();
            if (!res.ok) throw new Error(created.error);

            setName('');
            setDescription('');
            await fetchProjects();
            setSelectedProjectId(created.id);
        } catch (err) {
            setError(err.message);
        }
    };

    const handleCreateTask = async (e) => {
        e.preventDefault();
        if (!selectedProjectId) return;
        setTaskSubmitting(true);
        setError(null);
        try {
            const body = { title: taskTitle };
            if (taskDescription.trim()) body.description = taskDescription.trim();
            if (taskColumnId) body.columnId = taskColumnId;

            const res = await apiFetch(
                `/api/projects/${selectedProjectId}/tasks`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(body),
                },
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            setTaskTitle('');
            setTaskDescription('');
            setTaskColumnId('');
            await fetchProjectDetails(selectedProjectId);
        } catch (err) {
            setError(err.message);
        } finally {
            setTaskSubmitting(false);
        }
    };

    const handleUpdateTaskStatus = async (taskId, newColumnId) => {
        setError(null);
        try {
            const res = await apiFetch(
                `/api/tasks/${taskId}/status`,
                {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        columnId: newColumnId,
                    }),
                },
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            await fetchProjectDetails(selectedProjectId);
        } catch (err) {
            setError(err.message);
        }
    };

    const handleDeleteTask = async (taskId) => {
        setError(null);
        try {
            const res = await apiFetch(
                `/api/tasks/${taskId}`,
                {
                    method: 'DELETE',
                },
            );
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data.error || 'Erreur lors de la suppression de la tâche');
            }

            await fetchProjectDetails(selectedProjectId);
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <div>
            {error && <Alert variant="danger" className="py-2">{error}</Alert>}

            <Row>
                <Col md={4}>
                    <Card className="p-3 mb-3">
                        <h6 className="font-weight-bold mb-2">
                            <i className="fas fa-plus-circle text-primary mr-1"></i> Nouveau Projet (POST /api/projects)
                        </h6>
                        <Form onSubmit={handleCreateProject}>
                            <Form.Group className="mb-2">
                                <Form.Control
                                    size="sm"
                                    type="text"
                                    required
                                    placeholder="Nom du projet *"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                />
                            </Form.Group>
                            <Form.Group className="mb-2">
                                <Form.Control
                                    size="sm"
                                    type="text"
                                    placeholder="Description (optionnelle)"
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                />
                            </Form.Group>
                            <Button size="sm" variant="success" block type="submit">
                                Créer le projet
                            </Button>
                        </Form>
                    </Card>

                    <Card className="p-3">
                        <div className="d-flex justify-content-between align-items-center mb-2">
                            <h6 className="font-weight-bold m-0">
                                <i className="fas fa-folder-open text-warning mr-1"></i> Vos Projets (GET /api/projects)
                            </h6>
                            <Button size="sm" variant="link" onClick={fetchProjects} className="p-0">
                                <i className="fas fa-sync-alt"></i>
                            </Button>
                        </div>

                        {loading ? (
                            <div className="text-center py-3"><Spinner animation="border" size="sm" /></div>
                        ) : projects.length === 0 ? (
                            <p className="text-muted small text-center my-3">Aucun projet pour le moment. Créez-en un au-dessus !</p>
                        ) : (
                            <div>
                                {projects.map((p) => (
                                    <div
                                        key={p.id}
                                        className={`project-item p-2 mb-2 border rounded ${selectedProjectId === p.id ? 'active' : ''}`}
                                        onClick={() => setSelectedProjectId(p.id)}
                                    >
                                        <div className="font-weight-bold small text-truncate">{p.name}</div>
                                        {p.description && (
                                            <div className="text-muted text-truncate" style={{ fontSize: '0.8rem' }}>
                                                {p.description}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>
                </Col>

                <Col md={8}>
                    <Card className="p-3">
                        <div className="d-flex justify-content-between align-items-center mb-3">
                            <h6 className="font-weight-bold m-0">
                                <i className="fas fa-th-large text-info mr-1"></i> Vue Projet & Colonnes (GET /api/projects/:id)
                            </h6>
                            {detailLoading && <Spinner animation="border" size="sm" />}
                        </div>

                        {!selectedProject ? (
                            <div className="text-muted text-center py-5">
                                Sélectionnez un projet à gauche pour afficher ses détails
                            </div>
                        ) : (
                            <div>
                                <div className="mb-3 p-3 bg-light rounded">
                                    <h5 className="font-weight-bold m-0">{selectedProject.name}</h5>
                                    {selectedProject.description && (
                                        <p className="text-muted small m-0 mt-1">{selectedProject.description}</p>
                                    )}
                                    <div className="text-muted small mt-2">
                                        <code>ID: {selectedProject.id}</code>
                                    </div>
                                </div>

                                <Row>
                                    {(selectedProject.columns || []).map((col) => (
                                        <Col key={col.id} md={4} className="mb-3">
                                            <div className="kanban-col">
                                                <div className="kanban-col-title">
                                                    <span>{col.name}</span>
                                                    <Badge variant="secondary">{(col.tasks || []).length}</Badge>
                                                </div>

                                                {(col.tasks || []).length === 0 ? (
                                                    <div className="text-muted text-center small mt-3" style={{ opacity: 0.7 }}>
                                                        Aucune tâche
                                                    </div>
                                                ) : (
                                                    col.tasks.map((task) => (
                                                        <Card key={task.id} className="p-2 mb-2 shadow-sm border-0">
                                                            <div className="d-flex justify-content-between align-items-start">
                                                                <div className="font-weight-bold small">{task.title}</div>
                                                                <Button
                                                                    size="sm"
                                                                    variant="link"
                                                                    className="p-0 text-danger"
                                                                    title="Supprimer la tâche (DELETE /api/tasks/:id)"
                                                                    onClick={() => handleDeleteTask(task.id)}
                                                                >
                                                                    <i className="fas fa-trash-alt fa-xs"></i>
                                                                </Button>
                                                            </div>
                                                            {task.description && (
                                                                <div className="text-muted small mt-1">{task.description}</div>
                                                            )}
                                                            <div className="d-flex align-items-center justify-content-between mt-2 pt-1 border-top">
                                                                <span className="text-muted" style={{ fontSize: '0.75rem' }}>Déplacer :</span>
                                                                <div className="btn-group btn-group-sm">
                                                                    {(selectedProject.columns || []).map((targetCol) => (
                                                                        <Button
                                                                            key={targetCol.id}
                                                                            size="sm"
                                                                            variant={targetCol.id === col.id ? 'secondary' : 'outline-primary'}
                                                                            disabled={targetCol.id === col.id}
                                                                            style={{ fontSize: '0.7rem', padding: '2px 6px' }}
                                                                            onClick={() => handleUpdateTaskStatus(task.id, targetCol.id)}
                                                                        >
                                                                            {targetCol.name}
                                                                        </Button>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        </Card>
                                                    ))
                                                )}
                                            </div>
                                        </Col>
                                    ))}
                                </Row>

                                <Card className="p-3 mt-3 bg-light border-0">
                                    <h6 className="font-weight-bold mb-2">
                                        <i className="fas fa-plus-circle text-info mr-1"></i> Ajouter une Tâche (POST /api/projects/:projectId/tasks)
                                    </h6>
                                    <Form onSubmit={handleCreateTask}>
                                        <Row>
                                            <Col md={5}>
                                                <Form.Control
                                                    size="sm"
                                                    type="text"
                                                    required
                                                    placeholder="Titre de la tâche *"
                                                    value={taskTitle}
                                                    onChange={(e) => setTaskTitle(e.target.value)}
                                                />
                                            </Col>
                                            <Col md={4}>
                                                <Form.Control
                                                    size="sm"
                                                    type="text"
                                                    placeholder="Description (optionnelle)"
                                                    value={taskDescription}
                                                    onChange={(e) => setTaskDescription(e.target.value)}
                                                />
                                            </Col>
                                            <Col md={3}>
                                                <Form.Control
                                                    as="select"
                                                    size="sm"
                                                    value={taskColumnId}
                                                    onChange={(e) => setTaskColumnId(e.target.value)}
                                                >
                                                    <option value="">(Première colonne par défaut)</option>
                                                    {(selectedProject.columns || []).map((c) => (
                                                        <option key={c.id} value={c.id}>{c.name}</option>
                                                    ))}
                                                </Form.Control>
                                            </Col>
                                        </Row>
                                        <div className="mt-2 text-right">
                                            <Button size="sm" variant="primary" type="submit" disabled={taskSubmitting}>
                                                {taskSubmitting ? <Spinner animation="border" size="sm" /> : "Ajouter la tâche"}
                                            </Button>
                                        </div>
                                    </Form>
                                </Card>
                            </div>
                        )}
                    </Card>
                </Col>
            </Row>
        </div>
    );
}

function TodoListCard() {
    const [items, setItems] = useState(null);

    useEffect(() => {
        apiFetch('/items')
            .then(response => {
                if (!response.ok) {
                    throw new Error('Unable to load items');
                }

                return response.json();
            })
            .then(setItems)
            .catch(error => {
                if (error.message !== 'Authentication required') {
                    console.error('Unable to load items:', error);
                    setItems([]);
                }
            });
    }, []);

    const onNewItem = useCallback((newItem) => {
        setItems((prev) => [...prev, newItem]);
    }, []);

    const onItemUpdate = useCallback((item) => {
        setItems((prev) => {
            const index = prev.findIndex((i) => i.id === item.id);
            return [...prev.slice(0, index), item, ...prev.slice(index + 1)];
        });
    }, []);

    const onItemRemoval = useCallback((item) => {
        setItems((prev) => {
            const index = prev.findIndex((i) => i.id === item.id);
            return [...prev.slice(0, index), ...prev.slice(index + 1)];
        });
    }, []);

    if (items === null) return <div className="text-center py-4"><Spinner animation="border" /></div>;

    return (
        <Card className="p-3">
            <h6 className="font-weight-bold mb-3">Ancienne Liste d'items (/items)</h6>
            <AddItemForm onNewItem={onNewItem} />
            {items.length === 0 && <p className="text-center text-muted small my-3">Aucun item pour l'instant !</p>}
            {items.map((item) => (
                <ItemDisplay
                    item={item}
                    key={item.id}
                    onItemUpdate={onItemUpdate}
                    onItemRemoval={onItemRemoval}
                />
            ))}
        </Card>
    );
}

function AddItemForm({ onNewItem }) {
    const { InputGroup } = ReactBootstrap;
    const [newItem, setNewItem] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const submitNewItem = (e) => {
        e.preventDefault();
        setSubmitting(true);
        apiFetch('/items', {
            method: 'POST',
            body: JSON.stringify({
                name: newItem.trim(),
            }),
            headers: {
                'Content-Type': 'application/json',
            },
        })
            .then(response => {
                if (!response.ok) {
                    throw new Error('Unable to create item');
                }

                return response.json();
            })
            .then((item) => {
                onNewItem(item);
                setNewItem('');
            })
            .catch(error => {
                if (error.message !== 'Authentication required') {
                    console.error(
                        'Unable to create item:',
                        error,
                    );
                }
            })
            .finally(() => {
                setSubmitting(false);
            });
    };

    return (
        <Form onSubmit={submitNewItem}>
            <InputGroup className="mb-3">
                <Form.Control
                    value={newItem}
                    onChange={(e) => setNewItem(e.target.value)}
                    type="text"
                    placeholder="Nouvel item..."
                />

                <InputGroup.Append>
                    <Button type="submit" variant="success" disabled={!newItem.length || submitting}>
                        {submitting ? 'Ajout...' : 'Ajouter'}
                    </Button>
                </InputGroup.Append>
            </InputGroup>
        </Form>
    );
}

function ItemDisplay({ item, onItemUpdate, onItemRemoval }) {
    const toggleCompletion = () => {
        apiFetch(`/items/${item.id}`, {
            method: 'PUT',
            body: JSON.stringify({ name: item.name, completed: !item.completed }),
            headers: { 'Content-Type': 'application/json' },
        })
            .then(response => {
                if (!response.ok) {
                    throw new Error('Unable to update item');
                }

                return response.json();
            })
            .then(onItemUpdate)
            .catch(error => {
                if (error.message !== 'Authentication required') {
                    console.error('Unable to update item:', error);
                }
            });
    };

    const removeItem = () => {
        apiFetch(`/items/${item.id}`, {
            method: 'DELETE',
        })
            .then(response => {
                if (!response.ok) {
                    throw new Error('Unable to delete item');
                }

                onItemRemoval(item);
            })
            .catch(error => {
                if (error.message !== 'Authentication required') {
                    console.error('Unable to delete item:', error);
                }
            });
    };

    return (
        <div className="d-flex justify-content-between align-items-center py-2 border-bottom">
            <div className="d-flex align-items-center">
                <Button size="sm" variant="link" onClick={toggleCompletion} className="p-0 mr-2">
                    <i className={`far ${item.completed ? 'fa-check-square text-success' : 'fa-square text-muted'}`} />
                </Button>
                <span style={{ textDecoration: item.completed ? 'line-through' : 'none' }}>{item.name}</span>
            </div>
            <Button size="sm" variant="link" onClick={removeItem} className="p-0 text-danger">
                <i className="fa fa-trash" />
            </Button>
        </div>
    );
}

ReactDOM.render(
    <App />,
    document.getElementById('root'),
);
