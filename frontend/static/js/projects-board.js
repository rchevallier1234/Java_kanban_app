var useState = React.useState;
var useEffect = React.useEffect;
var useCallback = React.useCallback;
var Row = ReactBootstrap.Row;
var Col = ReactBootstrap.Col;
var Card = ReactBootstrap.Card;
var Button = ReactBootstrap.Button;
var Form = ReactBootstrap.Form;
var Alert = ReactBootstrap.Alert;
var Badge = ReactBootstrap.Badge;
var Spinner = ReactBootstrap.Spinner;

function ProjectsView(props) {
    var userId = props.userId;
    var _useState = useState([]);
    var projects = _useState[0];
    var setProjects = _useState[1];
    var _useState2 = useState(null);
    var selectedProjectId = _useState2[0];
    var setSelectedProjectId = _useState2[1];
    var _useState3 = useState(null);
    var selectedProject = _useState3[0];
    var setSelectedProject = _useState3[1];
    var _useState4 = useState('');
    var name = _useState4[0];
    var setName = _useState4[1];
    var _useState5 = useState('');
    var description = _useState5[0];
    var setDescription = _useState5[1];
    var _useState6 = useState(false);
    var loading = _useState6[0];
    var setLoading = _useState6[1];
    var _useState7 = useState(false);
    var detailLoading = _useState7[0];
    var setDetailLoading = _useState7[1];
    var _useState8 = useState(null);
    var error = _useState8[0];
    var setError = _useState8[1];
    var _useState9 = useState('');
    var taskTitle = _useState9[0];
    var setTaskTitle = _useState9[1];
    var _useState10 = useState('');
    var taskDescription = _useState10[0];
    var setTaskDescription = _useState10[1];
    var _useState11 = useState('');
    var taskColumnId = _useState11[0];
    var setTaskColumnId = _useState11[1];
    var _useState12 = useState(false);
    var taskSubmitting = _useState12[0];
    var setTaskSubmitting = _useState12[1];

    var fetchProjects = useCallback(function () {
        setLoading(true);
        setError(null);

        return apiFetch('/projects')
            .then(function (res) {
                return res.json().then(function (data) {
                    return { res: res, data: data };
                });
            })
            .then(function (_ref) {
                var res = _ref.res;
                var data = _ref.data;

                if (!res.ok) {
                    throw new Error(data.error || 'Impossible de charger les projets');
                }

                setProjects(data);
                setSelectedProjectId(function (currentSelectedProjectId) {
                    if (currentSelectedProjectId && data.some(function (project) { return project.id === currentSelectedProjectId; })) {
                        return currentSelectedProjectId;
                    }

                    return data.length > 0 ? data[0].id : null;
                });
            })
            .catch(function (err) {
                setError(err.message);
            })
            .finally(function () {
                setLoading(false);
            });
    }, [userId]);

    var fetchProjectDetails = useCallback(function (projectId) {
        if (!projectId) {
            setSelectedProject(null);
            return Promise.resolve();
        }

        setDetailLoading(true);

        return apiFetch(`/projects/${projectId}`)
            .then(function (res) {
                return res.json().then(function (data) {
                    return { res: res, data: data };
                });
            })
            .then(function (_ref2) {
                var res = _ref2.res;
                var data = _ref2.data;

                if (!res.ok) {
                    throw new Error(data.error || 'Impossible de charger le projet');
                }

                setSelectedProject(data);
            })
            .catch(function (err) {
                setError(err.message);
            })
            .finally(function () {
                setDetailLoading(false);
            });
    }, [userId]);

    useEffect(function () {
        fetchProjects();
    }, [fetchProjects]);

    useEffect(function () {
        fetchProjectDetails(selectedProjectId);
    }, [selectedProjectId, fetchProjectDetails]);

    function handleCreateProject(e) {
        e.preventDefault();
        setError(null);

        apiFetch('/projects', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                name: name,
                description: description,
            }),
        })
            .then(function (res) {
                return res.json().then(function (data) {
                    return { res: res, data: data };
                });
            })
            .then(function (_ref3) {
                var res = _ref3.res;
                var data = _ref3.data;

                if (!res.ok) {
                    throw new Error(data.error || 'Impossible de créer le projet');
                }

                setName('');
                setDescription('');
                return fetchProjects().then(function () {
                    setSelectedProjectId(data.id);
                });
            })
            .catch(function (err) {
                setError(err.message);
            });
    }

    function handleCreateTask(e) {
        e.preventDefault();

        if (!selectedProjectId) {
            return;
        }

        setTaskSubmitting(true);
        setError(null);

        var body = { title: taskTitle };

        if (taskDescription.trim()) {
            body.description = taskDescription.trim();
        }

        if (taskColumnId) {
            body.columnId = taskColumnId;
        }

        apiFetch(`/projects/${selectedProjectId}/tasks`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
        })
            .then(function (res) {
                return res.json().then(function (data) {
                    return { res: res, data: data };
                });
            })
            .then(function (_ref4) {
                var res = _ref4.res;
                var data = _ref4.data;

                if (!res.ok) {
                    throw new Error(data.error || 'Impossible de créer la tâche');
                }

                setTaskTitle('');
                setTaskDescription('');
                setTaskColumnId('');
                return fetchProjectDetails(selectedProjectId);
            })
            .catch(function (err) {
                setError(err.message);
            })
            .finally(function () {
                setTaskSubmitting(false);
            });
    }

    function handleUpdateTaskStatus(taskId, newColumnId) {
        setError(null);

        apiFetch(`/api/tasks/${taskId}/status`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                columnId: newColumnId,
            }),
        })
            .then(function (res) {
                return res.json().then(function (data) {
                    return { res: res, data: data };
                });
            })
            .then(function (_ref5) {
                var res = _ref5.res;
                var data = _ref5.data;

                if (!res.ok) {
                    throw new Error(data.error || 'Impossible de déplacer la tâche');
                }

                return fetchProjectDetails(selectedProjectId);
            })
            .catch(function (err) {
                setError(err.message);
            });
    }

    function handleDeleteTask(taskId) {
        setError(null);

        apiFetch(`/api/tasks/${taskId}`, {
            method: 'DELETE',
        })
            .then(function (res) {
                if (!res.ok) {
                    return res.json().catch(function () {
                        return {};
                    }).then(function (data) {
                        throw new Error(data.error || 'Impossible de supprimer la tâche');
                    });
                }

                return fetchProjectDetails(selectedProjectId);
            })
            .catch(function (err) {
                setError(err.message);
            });
    }

    return (
        <div>
            {error && <Alert variant="danger" className="py-2">{error}</Alert>}

            <Row>
                <Col md={4}>
                    <Card className="p-3 mb-3">
                        <h6 className="font-weight-bold mb-2">
                            <i className="fas fa-plus-circle text-primary mr-1"></i> Nouveau projet
                        </h6>
                        <Form onSubmit={handleCreateProject}>
                            <Form.Group className="mb-2">
                                <Form.Control
                                    size="sm"
                                    type="text"
                                    required
                                    placeholder="Nom du projet *"
                                    value={name}
                                    onChange={function (e) { return setName(e.target.value); }}
                                />
                            </Form.Group>
                            <Form.Group className="mb-2">
                                <Form.Control
                                    size="sm"
                                    type="text"
                                    placeholder="Description"
                                    value={description}
                                    onChange={function (e) { return setDescription(e.target.value); }}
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
                                <i className="fas fa-folder-open text-warning mr-1"></i> Vos projets
                            </h6>
                            <Button size="sm" variant="link" onClick={fetchProjects} className="p-0">
                                <i className="fas fa-sync-alt"></i>
                            </Button>
                        </div>

                        {loading ? (
                            <div className="text-center py-3"><Spinner animation="border" size="sm" /></div>
                        ) : projects.length === 0 ? (
                            <p className="text-muted small text-center my-3">Aucun projet pour le moment. Créez-en un au-dessus.</p>
                        ) : (
                            <div>
                                {projects.map(function (project) {
                                    return (
                                        <div
                                            key={project.id}
                                            className={`project-item p-2 mb-2 border rounded ${selectedProjectId === project.id ? 'active' : ''}`}
                                            onClick={function () { return setSelectedProjectId(project.id); }}
                                        >
                                            <div className="font-weight-bold small text-truncate">{project.name}</div>
                                            {project.description && (
                                                <div className="text-muted text-truncate" style={{ fontSize: '0.8rem' }}>
                                                    {project.description}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </Card>
                </Col>

                <Col md={8}>
                    <Card className="p-3">
                        <div className="d-flex justify-content-between align-items-center mb-3">
                            <h6 className="font-weight-bold m-0">
                                <i className="fas fa-th-large text-info mr-1"></i> Tableau du projet
                            </h6>
                            {detailLoading && <Spinner animation="border" size="sm" />}
                        </div>

                        {!selectedProject ? (
                            <div className="text-muted text-center py-5">
                                Sélectionnez un projet à gauche pour afficher son tableau.
                            </div>
                        ) : (
                            <div className="kanban-board-shell">
                                <div className="mb-3 p-3 bg-light rounded">
                                    <h5 className="font-weight-bold m-0">{selectedProject.name}</h5>
                                    {selectedProject.description && (
                                        <p className="text-muted small m-0 mt-1">{selectedProject.description}</p>
                                    )}
                                </div>

                                <Row className="kanban-board-row">
                                    {(selectedProject.columns || []).map(function (column, index) {
                                        return (
                                            <Col key={column.id} md={4} className="mb-3">
                                                <div className={`kanban-col kanban-col-${getColumnTone(column.name, index)}`}>
                                                    <div className="kanban-col-title">
                                                        <span>{column.name}</span>
                                                        <Badge variant="secondary">{(column.tasks || []).length}</Badge>
                                                    </div>

                                                    <div className="kanban-col-content">
                                                        {(column.tasks || []).length === 0 ? (
                                                            <div className="text-muted text-center small mt-3" style={{ opacity: 0.7 }}>
                                                                Aucune tâche
                                                            </div>
                                                        ) : (
                                                            column.tasks.map(function (task) {
                                                                return (
                                                                    <Card key={task.id} className="kanban-task-card p-2 mb-2 border-0">
                                                                        <div className="d-flex justify-content-between align-items-start">
                                                                            <div className="kanban-task-title">{task.title}</div>
                                                                            <Button
                                                                                size="sm"
                                                                                variant="light"
                                                                                className="kanban-task-delete p-0"
                                                                                title="Supprimer la tâche"
                                                                                onClick={function () { return handleDeleteTask(task.id); }}
                                                                            >
                                                                                <i className="fas fa-trash-alt fa-xs"></i>
                                                                            </Button>
                                                                        </div>
                                                                        {task.description && (
                                                                            <div className="kanban-task-description">{task.description}</div>
                                                                        )}
                                                                        <div className="kanban-task-actions mt-2 pt-2">
                                                                            <span className="kanban-task-actions-label">Déplacer</span>
                                                                            <div className="kanban-task-actions-group">
                                                                                {(selectedProject.columns || []).map(function (targetColumn) {
                                                                                    return (
                                                                                        <Button
                                                                                            key={targetColumn.id}
                                                                                            size="sm"
                                                                                            variant={targetColumn.id === column.id ? 'secondary' : 'outline-secondary'}
                                                                                            disabled={targetColumn.id === column.id}
                                                                                            className="kanban-task-move"
                                                                                            onClick={function () { return handleUpdateTaskStatus(task.id, targetColumn.id); }}
                                                                                        >
                                                                                            {targetColumn.name}
                                                                                        </Button>
                                                                                    );
                                                                                })}
                                                                            </div>
                                                                        </div>
                                                                    </Card>
                                                                );
                                                            })
                                                        )}
                                                    </div>
                                                </div>
                                            </Col>
                                        );
                                    })}
                                </Row>

                                <Card className="p-3 mt-3 bg-light border-0">
                                    <h6 className="font-weight-bold mb-2">
                                        <i className="fas fa-plus-circle text-info mr-1"></i> Ajouter une tâche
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
                                                    onChange={function (e) { return setTaskTitle(e.target.value); }}
                                                />
                                            </Col>
                                            <Col md={4}>
                                                <Form.Control
                                                    size="sm"
                                                    type="text"
                                                    placeholder="Description"
                                                    value={taskDescription}
                                                    onChange={function (e) { return setTaskDescription(e.target.value); }}
                                                />
                                            </Col>
                                            <Col md={3}>
                                                <Form.Control
                                                    as="select"
                                                    size="sm"
                                                    value={taskColumnId}
                                                    onChange={function (e) { return setTaskColumnId(e.target.value); }}
                                                >
                                                    <option value="">Première colonne par défaut</option>
                                                    {(selectedProject.columns || []).map(function (column) {
                                                        return <option key={column.id} value={column.id}>{column.name}</option>;
                                                    })}
                                                </Form.Control>
                                            </Col>
                                        </Row>
                                        <div className="mt-2 text-right">
                                            <Button size="sm" variant="primary" type="submit" disabled={taskSubmitting}>
                                                {taskSubmitting ? <Spinner animation="border" size="sm" /> : 'Ajouter la tâche'}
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