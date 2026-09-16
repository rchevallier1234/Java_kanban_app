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
    var _useState13 = useState(false);
    var showCreateProject = _useState13[0];
    var setShowCreateProject = _useState13[1];
    var _useState14 = useState(false);
    var projectsOpen = _useState14[0];
    var setProjectsOpen = _useState14[1];
    var _useState15 = useState(false);
    var showCreateTask = _useState15[0];
    var setShowCreateTask = _useState15[1];
    var _useState16 = useState(null);
    var editingTask = _useState16[0];
    var setEditingTask = _useState16[1];
    var _useState17 = useState(null);
    var draggedTaskId = _useState17[0];
    var setDraggedTaskId = _useState17[1];
    var _useState18 = useState(null);
    var dragOverColumnId = _useState18[0];
    var setDragOverColumnId = _useState18[1];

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
                setShowCreateProject(false);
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
                setShowCreateTask(false);
                return fetchProjectDetails(selectedProjectId);
            })
            .catch(function (err) {
                setError(err.message);
            })
            .finally(function () {
                setTaskSubmitting(false);
            });
    }

    function handleUpdateTask(e) {
        e.preventDefault();

        if (!editingTask) {
            return;
        }

        setTaskSubmitting(true);
        setError(null);

        apiFetch(`/api/tasks/${editingTask.id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                title: taskTitle,
                description: taskDescription,
            }),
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
                    throw new Error(data.error || 'Impossible de modifier la tâche');
                }

                updateTaskInProject(editingTask.id, {
                    title: data.title,
                    description: data.description,
                });
                setEditingTask(null);
                setTaskTitle('');
                setTaskDescription('');
            })
            .catch(function (err) {
                setError(err.message);
            })
            .finally(function () {
                setTaskSubmitting(false);
            });
    }

    function openEditTask(task) {
        setTaskTitle(task.title || '');
        setTaskDescription(task.description || '');
        setEditingTask(task);
        setShowCreateTask(false);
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

    function handleTaskDragStart(e, task) {
        setDraggedTaskId(task.id);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', task.id);
    }

    function handleTaskDragEnd() {
        setDraggedTaskId(null);
        setDragOverColumnId(null);
    }

    function handleColumnDragOver(e, columnId) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';

        if (dragOverColumnId !== columnId) {
            setDragOverColumnId(columnId);
        }
    }

    function handleColumnDragLeave(columnId) {
        setDragOverColumnId(function (current) {
            return current === columnId ? null : current;
        });
    }

    function handleColumnDrop(e, column) {
        e.preventDefault();

        var taskId = e.dataTransfer.getData('text/plain') || draggedTaskId;

        setDragOverColumnId(null);
        setDraggedTaskId(null);

        if (!taskId) {
            return;
        }

        var alreadyInColumn = (column.tasks || []).some(function (task) {
            return task.id === taskId;
        });

        if (alreadyInColumn) {
            return;
        }

        handleUpdateTaskStatus(taskId, column.id);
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

    function updateTaskInProject(taskId, updates) {
        setSelectedProject(function (currentProject) {
            if (!currentProject) {
                return currentProject;
            }

            return {
                ...currentProject,
                columns: (currentProject.columns || []).map(function (column) {
                    return {
                        ...column,
                        tasks: (column.tasks || []).map(function (task) {
                            if (task.id !== taskId) {
                                return task;
                            }

                            return {
                                ...task,
                                ...updates,
                            };
                        }),
                    };
                }),
            };
        });
    }

    return (
        <div className="projects-shell">
            {error && <Alert variant="danger" className="py-2">{error}</Alert>}

            <div className="projects-sidebar">
                <div className="projects-sidebar-actions">
                    <Button
                        variant="primary"
                        className="project-create-button"
                        onClick={function () { return setShowCreateProject(true); }}
                    >
                        Créer un espace
                    </Button>

                    <Button
                        variant="primary"
                        className="projects-toggle-button"
                        onClick={function () { return setProjectsOpen(function (value) { return !value; }); }}
                    >
                        <span className="projects-toggle-label">Vos projets</span>
                        <i className={`fas fa-chevron-down projects-toggle-icon ${projectsOpen ? 'open' : ''}`}></i>
                    </Button>
                </div>

                {projectsOpen && (
                    <Card className="projects-dropdown-card p-2">
                        <div className="d-flex justify-content-between align-items-center mb-2">
                            <span className="small font-weight-bold text-uppercase projects-dropdown-title">Projets</span>
                            <Button size="sm" variant="link" onClick={fetchProjects} className="p-0 projects-refresh-button">
                                <i className="fas fa-sync-alt"></i>
                            </Button>
                        </div>

                        {loading ? (
                            <div className="text-center py-3"><Spinner animation="border" size="sm" /></div>
                        ) : projects.length === 0 ? (
                            <p className="text-muted small mb-0">Aucun projet pour le moment.</p>
                        ) : (
                            <div className="projects-list">
                                {projects.map(function (project) {
                                    return (
                                        <button
                                            key={project.id}
                                            type="button"
                                            className={`project-list-item ${selectedProjectId === project.id ? 'active' : ''}`}
                                            onClick={function () { return setSelectedProjectId(project.id); }}
                                        >
                                            <span className="project-list-item-name">{project.name}</span>
                                            {project.description && (
                                                <span className="project-list-item-description">{project.description}</span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </Card>
                )}
            </div>

            <div className="projects-main">
                <Card className="p-3 projects-board-card">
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

                                <Button
                                    variant="primary"
                                    className="task-create-trigger"
                                    onClick={function () {
                                        setShowCreateTask(true);
                                        setEditingTask(null);
                                        setTaskTitle('');
                                        setTaskDescription('');
                                        setTaskColumnId('');
                                    }}
                                >
                                    Ajouter une tâche
                                </Button>

                                <div className="mb-3"></div>

                                <Row className="kanban-board-row">
                                    {(selectedProject.columns || []).map(function (column, index) {
                                        return (
                                            <Col key={column.id} md={4} className="mb-3">
                                                <div className={`kanban-col kanban-col-${getColumnTone(column.name, index)}`}>
                                                    <div className="kanban-col-title">
                                                        <span>{column.name}</span>
                                                        <Badge variant="secondary">{(column.tasks || []).length}</Badge>
                                                    </div>

                                                    <div
                                                        className={`kanban-col-content ${dragOverColumnId === column.id ? 'kanban-col-content-drag-over' : ''}`}
                                                        onDragOver={function (e) { return handleColumnDragOver(e, column.id); }}
                                                        onDragLeave={function () { return handleColumnDragLeave(column.id); }}
                                                        onDrop={function (e) { return handleColumnDrop(e, column); }}
                                                    >
                                                        {(column.tasks || []).length === 0 ? (
                                                            <div className="text-muted text-center small mt-3" style={{ opacity: 0.7 }}>
                                                                Aucune tâche
                                                            </div>
                                                        ) : (
                                                            column.tasks.map(function (task) {
                                                                return (
                                                                    <Card
                                                                        key={task.id}
                                                                        className={`kanban-task-card p-2 mb-2 border-0 ${draggedTaskId === task.id ? 'kanban-task-dragging' : ''}`}
                                                                        draggable
                                                                        onDragStart={function (e) { return handleTaskDragStart(e, task); }}
                                                                        onDragEnd={handleTaskDragEnd}
                                                                    >
                                                                        <div className="d-flex justify-content-between align-items-start">
                                                                            <div className="kanban-task-title">{task.title}</div>
                                                                            <div className="d-flex align-items-center">
                                                                                <Button
                                                                                    size="sm"
                                                                                    variant="light"
                                                                                    className="kanban-task-edit p-0"
                                                                                    title="Modifier la tâche"
                                                                                    onClick={function () { return openEditTask(task); }}
                                                                                >
                                                                                    <i className="fas fa-pen fa-xs"></i>
                                                                                </Button>
                                                                                <Button
                                                                                    size="sm"
                                                                                    variant="light"
                                                                                    className="kanban-task-delete p-0 ml-1"
                                                                                    title="Supprimer la tâche"
                                                                                    onClick={function () { return handleDeleteTask(task.id); }}
                                                                                >
                                                                                    <i className="fas fa-trash-alt fa-xs"></i>
                                                                                </Button>
                                                                            </div>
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
                            </div>
                        )}
                </Card>
            </div>

            {showCreateTask && (
                <div className="project-popup-backdrop" onClick={function () { return setShowCreateTask(false); }}>
                    <Card className="project-popup-card p-4" onClick={function (e) { return e.stopPropagation(); }}>
                        <div className="d-flex justify-content-between align-items-center mb-3">
                            <h6 className="font-weight-bold m-0">Ajouter une tâche</h6>
                            <Button
                                size="sm"
                                variant="link"
                                className="p-0 text-muted"
                                onClick={function () { return setShowCreateTask(false); }}
                            >
                                <i className="fas fa-times"></i>
                            </Button>
                        </div>

                        <Form onSubmit={handleCreateTask}>
                            <Form.Group className="mb-3">
                                <Form.Label className="small font-weight-bold">Titre de la tâche</Form.Label>
                                <Form.Control
                                    type="text"
                                    required
                                    placeholder="Titre de la tâche *"
                                    value={taskTitle}
                                    onChange={function (e) { return setTaskTitle(e.target.value); }}
                                />
                            </Form.Group>
                            <Form.Group className="mb-3">
                                <Form.Label className="small font-weight-bold">Description</Form.Label>
                                <Form.Control
                                    as="textarea"
                                    rows="3"
                                    placeholder="Description"
                                    value={taskDescription}
                                    onChange={function (e) { return setTaskDescription(e.target.value); }}
                                />
                            </Form.Group>
                            <Form.Group className="mb-3">
                                <Form.Label className="small font-weight-bold">Colonne</Form.Label>
                                <Form.Control
                                    as="select"
                                    value={taskColumnId}
                                    onChange={function (e) { return setTaskColumnId(e.target.value); }}
                                >
                                    <option value="">Première colonne par défaut</option>
                                    {(selectedProject.columns || []).map(function (column) {
                                        return <option key={column.id} value={column.id}>{column.name}</option>;
                                    })}
                                </Form.Control>
                            </Form.Group>
                            <div className="d-flex justify-content-end gap-2 project-popup-actions">
                                <Button variant="outline-secondary" type="button" onClick={function () { return setShowCreateTask(false); }}>
                                    Annuler
                                </Button>
                                <Button variant="primary" className="project-popup-submit" type="submit" disabled={taskSubmitting}>
                                    {taskSubmitting ? 'Création...' : 'Ajouter la tâche'}
                                </Button>
                            </div>
                        </Form>
                    </Card>
                </div>
            )}

            {editingTask && (
                <div className="project-popup-backdrop" onClick={function () { return setEditingTask(null); }}>
                    <Card className="project-popup-card p-4" onClick={function (e) { return e.stopPropagation(); }}>
                        <div className="d-flex justify-content-between align-items-center mb-3">
                            <h6 className="font-weight-bold m-0">Modifier la tâche</h6>
                            <Button
                                size="sm"
                                variant="link"
                                className="p-0 text-muted"
                                onClick={function () { return setEditingTask(null); }}
                            >
                                <i className="fas fa-times"></i>
                            </Button>
                        </div>

                        <Form onSubmit={handleUpdateTask}>
                            <Form.Group className="mb-3">
                                <Form.Label className="small font-weight-bold">Titre de la tâche</Form.Label>
                                <Form.Control
                                    type="text"
                                    required
                                    placeholder="Titre de la tâche *"
                                    value={taskTitle}
                                    onChange={function (e) { return setTaskTitle(e.target.value); }}
                                />
                            </Form.Group>
                            <Form.Group className="mb-3">
                                <Form.Label className="small font-weight-bold">Description</Form.Label>
                                <Form.Control
                                    as="textarea"
                                    rows="3"
                                    placeholder="Description"
                                    value={taskDescription}
                                    onChange={function (e) { return setTaskDescription(e.target.value); }}
                                />
                            </Form.Group>
                            <div className="d-flex justify-content-end gap-2 project-popup-actions">
                                <Button variant="outline-secondary" type="button" onClick={function () { return setEditingTask(null); }}>
                                    Annuler
                                </Button>
                                <Button variant="primary" className="project-popup-submit" type="submit" disabled={taskSubmitting}>
                                    {taskSubmitting ? 'Mise à jour...' : 'Enregistrer'}
                                </Button>
                            </div>
                        </Form>
                    </Card>
                </div>
            )}

            {showCreateProject && (
                <div className="project-popup-backdrop" onClick={function () { return setShowCreateProject(false); }}>
                    <Card className="project-popup-card p-4" onClick={function (e) { return e.stopPropagation(); }}>
                        <div className="d-flex justify-content-between align-items-center mb-3">
                            <h6 className="font-weight-bold m-0">Créer un espace</h6>
                            <Button
                                size="sm"
                                variant="link"
                                className="p-0 text-muted"
                                onClick={function () { return setShowCreateProject(false); }}
                            >
                                <i className="fas fa-times"></i>
                            </Button>
                        </div>

                        <Form onSubmit={handleCreateProject}>
                            <Form.Group className="mb-3">
                                <Form.Label className="small font-weight-bold">Nom du projet</Form.Label>
                                <Form.Control
                                    type="text"
                                    required
                                    placeholder="Nom du projet *"
                                    value={name}
                                    onChange={function (e) { return setName(e.target.value); }}
                                />
                            </Form.Group>
                            <Form.Group className="mb-3">
                                <Form.Label className="small font-weight-bold">Description</Form.Label>
                                <Form.Control
                                    as="textarea"
                                    rows="3"
                                    placeholder="Description"
                                    value={description}
                                    onChange={function (e) { return setDescription(e.target.value); }}
                                />
                            </Form.Group>
                            <div className="d-flex justify-content-end gap-2 project-popup-actions">
                                <Button variant="outline-secondary" type="button" onClick={function () { return setShowCreateProject(false); }}>
                                    Annuler
                                </Button>
                                <Button variant="primary" className="project-popup-submit" type="submit">
                                    Créer le projet
                                </Button>
                            </div>
                        </Form>
                    </Card>
                </div>
            )}
        </div>
    );
}