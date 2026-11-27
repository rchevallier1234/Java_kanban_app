var useState = React.useState;
var useEffect = React.useEffect;
var useCallback = React.useCallback;
var useRef = React.useRef;
var Card = ReactBootstrap.Card;
var Button = ReactBootstrap.Button;
var Form = ReactBootstrap.Form;
var Alert = ReactBootstrap.Alert;
var Badge = ReactBootstrap.Badge;
var Spinner = ReactBootstrap.Spinner;

var PRIORITY_OPTIONS = [
    { value: 'LOW', label: 'Faible', className: 'task-priority-low' },
    { value: 'MEDIUM', label: 'Moyenne', className: 'task-priority-medium' },
    { value: 'URGENT', label: 'Urgente', className: 'task-priority-urgent' },
];

function getPriorityMeta(priority) {
    var normalized = (priority || 'MEDIUM').toUpperCase();
    var known = PRIORITY_OPTIONS.find(function (option) { return option.value === normalized; });

    if (known) {
        return known;
    }

    return {
        value: normalized,
        label: normalized === 'HIGH' ? 'Haute' : normalized,
        className: normalized === 'HIGH' ? 'task-priority-urgent' : 'task-priority-medium',
    };
}

function isTaskOverdue(dueDate, completed) {
    if (!dueDate || completed) {
        return false;
    }

    var parsedDate = new Date(dueDate);
    return !isNaN(parsedDate.getTime()) && parsedDate.getTime() < Date.now();
}

function formatTaskDate(dueDate) {
    if (!dueDate) {
        return '';
    }

    var datePart = typeof dueDate === 'string' ? dueDate.slice(0, 10) : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
        var localParts = datePart.split('-');
        return `${localParts[2]}/${localParts[1]}/${localParts[0]}`;
    }

    var parsedDate = new Date(dueDate);
    if (isNaN(parsedDate.getTime())) {
        return dueDate;
    }

    return parsedDate.toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
}

function getTaskDateInputValue(dueDate) {
    if (!dueDate) {
        return '';
    }

    if (typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dueDate)) {
        return dueDate.slice(0, 10);
    }

    var parsedDate = new Date(dueDate);
    if (isNaN(parsedDate.getTime())) {
        return '';
    }

    return `${parsedDate.getFullYear()}-${String(parsedDate.getMonth() + 1).padStart(2, '0')}-${String(parsedDate.getDate()).padStart(2, '0')}`;
}

function toApiDueDate(dateValue) {
    return dateValue ? `${dateValue}T23:59:59.000Z` : null;
}

function getAssigneeInitials(task, assigneeOptions) {
    var assignedTo = task.assigned_to || task.assignedTo;
    var assignee = (assigneeOptions || []).find(function (option) { return option.id === assignedTo; });
    var label = assignee
        ? (assignee.displayName || assignee.display_name || assignee.email || assignee.id)
        : assignedTo;

    if (!label) {
        return '';
    }

    if (label.includes('@')) {
        label = label.split('@')[0];
    }

    var parts = label.replace(/[^a-zA-Z0-9]+/g, ' ').trim().split(' ');
    return parts.slice(0, 2).map(function (part) { return part.charAt(0); }).join('').toUpperCase() || label.slice(0, 2).toUpperCase();
}

// TODO: Re-enable WebSocket board sync when migrated to the Java backend
// var boardSyncHandlers = {
//     onEvent: null,
//     onReconnect: null,
// };
//
// var getBoardSync = function () {
//     if (window.boardSync) {
//         return window.boardSync;
//     }
//
//     if (!window.BoardSync || !window.APP_CONFIG.WS_URL) {
//         return null;
//     }
//
//     window.boardSync = window.BoardSync.createBoardSync({
//         url: window.APP_CONFIG.WS_URL,
//         onEvent: function (frame) {
//             if (boardSyncHandlers.onEvent) {
//                 boardSyncHandlers.onEvent(frame);
//             }
//         },
//         onReconnect: function (projectId) {
//             if (boardSyncHandlers.onReconnect) {
//                 boardSyncHandlers.onReconnect(projectId);
//             }
//         },
//         onError: function (message) {
//             console.warn('Realtime sync error', message);
//         },
//     });
//
//     return window.boardSync;
// };

function TaskCard(props) {
    var task = props.task;
    var completed = props.completed;
    var priority = getPriorityMeta(task.priority);
    var overdue = isTaskOverdue(task.due_date || task.dueDate, completed);
    var assignedTo = task.assigned_to || task.assignedTo;
    var initials = getAssigneeInitials(task, props.assigneeOptions);

    return (
        <Card
            className={
                `kanban-task-card p-2 mb-2 border-0 ` +
                `${overdue ? 'kanban-task-card-overdue' : ''} ` +
                `${props.dragging ? 'kanban-task-dragging' : ''}`
            }
            draggable
            onDragStart={props.onDragStart}
            onDragEnd={props.onDragEnd}>
                <div className="d-flex justify-content-between align-items-start">
                <div className="kanban-task-title">{task.title}</div>
                <div className="d-flex align-items-center">
                    <Button size="sm" variant="light" className="kanban-task-edit p-0" title="Modifier la tâche" aria-label={`Modifier la tâche : ${task.title}`} onClick={function () { return props.onEdit(task); }}>
                        <i className="fas fa-pen fa-xs" aria-hidden="true"></i>
                    </Button>
                    <Button size="sm" variant="light" className="kanban-task-delete p-0 ml-1" title="Supprimer la tâche" aria-label={`Supprimer la tâche : ${task.title}`} onClick={function () { return props.onDelete(task.id); }}>
                        <i className="fas fa-trash-alt fa-xs" aria-hidden="true"></i>
                    </Button>
                </div>
            </div>
            <div className="task-card-metadata mt-2">
                <span className={`task-priority-badge ${priority.className}`}>{priority.label}</span>
                <span className={`task-due-date-badge ${overdue ? 'task-due-date-overdue' : ''}`}>
                    <i className="far fa-calendar-alt mr-1" aria-hidden="true"></i>{overdue ? 'En retard · ' : ''}{task.due_date || task.dueDate ? formatTaskDate(task.due_date || task.dueDate) : 'Sans échéance'}
                </span>
                {assignedTo ? (
                    <span className="task-assignee-badge" title={`Assignée à ${assignedTo}`}>
                        <span className="task-assignee-avatar" aria-label={`Assignée à ${assignedTo}`}>{initials}</span>
                    </span>
                ) : null}
            </div>
            {task.description && <div className="kanban-task-description">{task.description}</div>}
            <div className="kanban-task-actions mt-2 pt-2">
                <span className="kanban-task-actions-label" id={`task-${task.id}-move-label`}>Déplacer</span>
                <div className="kanban-task-actions-group" aria-labelledby={`task-${task.id}-move-label`}>
                    {props.columns.map(function (targetColumn) {
                        return (
                            <Button key={targetColumn.id} size="sm" variant={targetColumn.id === props.columnId ? 'secondary' : 'outline-secondary'} disabled={targetColumn.id === props.columnId} className="kanban-task-move" aria-label={`Déplacer vers ${targetColumn.name}`} onClick={function () { return props.onMove(task.id, targetColumn.id); }}>
                                {targetColumn.name}
                            </Button>
                        );
                    })}
                </div>
            </div>
        </Card>
    );
}

function ProjectsView(props) {
    var userId = props.userId;
    var currentUser = props.currentUser || {};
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
    var _useState17 = useState(false);
    var showAddColumn = _useState17[0];
    var setShowAddColumn = _useState17[1];
    var _useState18 = useState('');
    var newColumnName = _useState18[0];
    var setNewColumnName = _useState18[1];
    var _useState19 = useState(false);
    var columnSubmitting = _useState19[0];
    var setColumnSubmitting = _useState19[1];
    var _useState20 = useState(null);
    var editingColumnId = _useState20[0];
    var setEditingColumnId = _useState20[1];
    var _useState21 = useState('');
    var editingColumnName = _useState21[0];
    var setEditingColumnName = _useState21[1];
    var _useState22 = useState(null);
    var draggedColumnId = _useState22[0];
    var setDraggedColumnId = _useState22[1];
    var _useState23 = useState(null);
    var columnDragOverId = _useState23[0];
    var setColumnDragOverId = _useState23[1];

    var _useState17 = useState(null);
    var draggedTaskId = _useState17[0];
    var setDraggedTaskId = _useState17[1];

    var _useState18 = useState(null);
    var dragOverColumnId = _useState18[0];
    var setDragOverColumnId = _useState18[1];

    var _useState19 = useState('');
    var taskPriority = _useState19[0];
    var setTaskPriority = _useState19[1];

    var _useState20 = useState('');
    var taskDueDate = _useState20[0];
    var setTaskDueDate = _useState20[1];

    var _useState21 = useState('');
    var taskAssignee = _useState21[0];
    var setTaskAssignee = _useState21[1];

    var _useState22 = useState('');
    var priorityFilter = _useState22[0];
    var setPriorityFilter = _useState22[1];

    var _useState23 = useState(false);
    var hideCompleted = _useState23[0];
    var setHideCompleted = _useState23[1];

    var _useState24 = useState('created');
    var taskSort = _useState24[0];
    var setTaskSort = _useState24[1];

    var membersModalState = useState(false);
    var showMembersModal = membersModalState[0];
    var setShowMembersModal = membersModalState[1];

    var invitationEmailState = useState('');
    var invitationEmail = invitationEmailState[0];
    var setInvitationEmail = invitationEmailState[1];

    var invitationSubmittingState = useState(false);
    var invitationSubmitting = invitationSubmittingState[0];
    var setInvitationSubmitting = invitationSubmittingState[1];

    var membersMessageState = useState(null);
    var membersMessage = membersMessageState[0];
    var setMembersMessage = membersMessageState[1];

    var membersErrorState = useState(null);
    var membersError = membersErrorState[0];
    var setMembersError = membersErrorState[1];

    var removingMemberState = useState(null);
    var removingMemberId = removingMemberState[0];
    var setRemovingMemberId = removingMemberState[1];

    var projectMembers = selectedProject && Array.isArray(selectedProject.members)
        ? selectedProject.members
        : [];

    var assigneeOptions = projectMembers.length > 0
        ? projectMembers
        : currentUser.id
            ? [
                {
                    id: currentUser.id,
                    email: currentUser.email,
                    displayName: currentUser.displayName,
                    role: 'OWNER',
                },
            ]
            : [];

    var currentUserRole = selectedProject
        ? selectedProject.current_user_role ||
            (selectedProject.owner_id === userId ? 'OWNER' : 'EDITOR')
        : null;

    var canManageMembers = currentUserRole === 'OWNER';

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

    // TODO: Re-enable WebSocket board sync subscription when migrated to the Java backend
    // var selectedProjectRef = useRef(selectedProject);
    // selectedProjectRef.current = selectedProject;
    //
    // boardSyncHandlers.onEvent = function (frame) {
    //     if (!selectedProjectId || String(frame.projectId) !== String(selectedProjectId)) {
    //         return;
    //     }
    //
    //     if (
    //         frame.type === 'MemberRemoved' &&
    //         frame.payload &&
    //         String(frame.payload.userId) === String(userId)
    //     ) {
    //         setShowMembersModal(false);
    //         setSelectedProject(null);
    //         fetchProjects().then(function () {
    //             setError('Vous avez été retiré de ce projet.');
    //         });
    //         return;
    //     }
    //
    //     if (window.BoardSync.applyBoardEvent(selectedProjectRef.current, frame) === null) {
    //         fetchProjectDetails(selectedProjectId);
    //         return;
    //     }
    //
    //     setSelectedProject(function (currentProject) {
    //         return window.BoardSync.applyBoardEvent(currentProject, frame) || currentProject;
    //     });
    // };
    //
    // boardSyncHandlers.onReconnect = function (projectId) {
    //     if (projectId && String(projectId) === String(selectedProjectId)) {
    //         fetchProjectDetails(selectedProjectId);
    //     }
    // };
    //
    // useEffect(function () {
    //     var sync = selectedProjectId ? getBoardSync() : null;
    //
    //     if (!sync) {
    //         return undefined;
    //     }
    //
    //     sync.subscribe(selectedProjectId);
    //
    //     return function () {
    //         sync.unsubscribe();
    //     };
    // }, [selectedProjectId]);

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

        var body = { title: taskTitle, priority: taskPriority || 'MEDIUM' };

        if (taskDescription.trim()) {
            body.description = taskDescription.trim();
        }

        if (taskColumnId) {
            body.columnId = taskColumnId;
        }

        if (taskDueDate) {
            body.dueDate = toApiDueDate(taskDueDate);
        }

        if (taskAssignee) {
            body.assignedTo = taskAssignee;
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
                setTaskPriority('MEDIUM');
                setTaskDueDate('');
                setTaskAssignee('');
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

        var originalTaskDate = getTaskDateInputValue(editingTask.due_date || editingTask.dueDate);
        var updateBody = {
            title: taskTitle,
            description: taskDescription,
            priority: taskPriority || 'MEDIUM',
            assignedTo: taskAssignee || null,
        };

        // Do not resend an unchanged overdue date: the backend correctly rejects
        // new dates in the past, but an old task may legitimately already be overdue.
        if (taskDueDate !== originalTaskDate) {
            updateBody.dueDate = toApiDueDate(taskDueDate);
        }

        apiFetch(`/tasks/${editingTask.id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(updateBody),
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
                    priority: data.priority,
                    due_date: data.due_date,
                    assigned_to: data.assigned_to,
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
        setTaskPriority(task.priority || 'MEDIUM');
        setTaskDueDate(getTaskDateInputValue(task.due_date || task.dueDate));
        setTaskAssignee(task.assigned_to || '');
        setEditingTask(task);
        setShowCreateTask(false);
    }

    function handleUpdateTaskStatus(
        taskId,
        newColumnId,
    ) {
        setError(null);

        var projectId = selectedProjectId;
        // TODO: Re-enable BoardSync optimistic update when WebSocket board sync is migrated to the Java backend
        // var previousTask = null;
        //
        // (selectedProject && selectedProject.columns || []).forEach(function (column) {
        //     (column.tasks || []).forEach(function (task) {
        //         if (task.id === taskId) {
        //             previousTask = { ...task, column_id: task.column_id || column.id };
        //         }
        //     });
        // });
        //
        // var applyTaskLocally = function (task) {
        //     setSelectedProject(function (currentProject) {
        //         if (!currentProject || currentProject.id !== projectId) {
        //             return currentProject;
        //         }
        //
        //         return window.BoardSync.applyBoardEvent(currentProject, {
        //             type: 'TaskMoved',
        //             projectId: projectId,
        //             payload: { task: task },
        //         }) || currentProject;
        //     });
        // };
        //
        // if (previousTask) {
        //     applyTaskLocally({ ...previousTask, column_id: newColumnId });
        // }
        //
        // var rollback = function () {
        //     if (previousTask) {
        //         applyTaskLocally(previousTask);
        //     } else {
        //         fetchProjectDetails(projectId);
        //     }
        // };

        apiFetch(
            `/tasks/${taskId}/status`,
            {
                method: 'PATCH',
                headers: {
                    'Content-Type':
                        'application/json',
                },
                body: JSON.stringify({
                    columnId: newColumnId,
                }),
            },
        )
            .then(function (res) {
                return res
                    .json()
                    .catch(function () {
                        return {};
                    })
                    .then(function (data) {
                        return {
                            res: res,
                            data: data,
                        };
                    });
            })
            .then(function (result) {
                if (!result.res.ok) {
                    throw new Error(
                        result.data.error ||
                            'Impossible de déplacer la tâche',
                    );
                }

                return fetchProjectDetails(projectId);
                // TODO: Re-enable BoardSync local update when WebSocket board sync is migrated to the Java backend
                // if (!previousTask) {
                //     return fetchProjectDetails(projectId);
                // }
                //
                // if (result.data && result.data.id === taskId && result.data.column_id) {
                //     applyTaskLocally(result.data);
                // }
            })
            .catch(function (err) {
                // rollback();
                setError(err.message);
            });
    }

    function handleTaskDragStart(
        event,
        task,
    ) {
        event.stopPropagation();

        setDraggedTaskId(task.id);

        event.dataTransfer.effectAllowed = 'move';

        event.dataTransfer.setData(
            'application/x-kanban-task',
            task.id,
        );
    }

    function handleTaskDragEnd(event) {
        event.stopPropagation();

        setDraggedTaskId(null);
        setDragOverColumnId(null);
    }

    function handleTaskColumnDragOver(
        event,
        columnId,
    ) {
        var types = Array.from(
            event.dataTransfer.types || [],
        );

        if (
            !types.includes(
                'application/x-kanban-task',
            )
        ) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        event.dataTransfer.dropEffect = 'move';

        if (dragOverColumnId !== columnId) {
            setDragOverColumnId(columnId);
        }
    }

    function handleTaskColumnDragLeave(
        event,
        columnId,
    ) {
        event.stopPropagation();

        setDragOverColumnId(function (current) {
            return current === columnId
                ? null
                : current;
        });
    }

    function handleTaskColumnDrop(
        event,
        column,
    ) {
        var taskId =
            event.dataTransfer.getData(
                'application/x-kanban-task',
            );

        if (!taskId) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        setDragOverColumnId(null);
        setDraggedTaskId(null);

        var alreadyInColumn =
            (column.tasks || []).some(
                function (task) {
                    return task.id === taskId;
                },
            );

        if (alreadyInColumn) {
            return;
        }

        handleUpdateTaskStatus(
            taskId,
            column.id,
        );
    }

    function handleDeleteTask(taskId) {
        setError(null);

        apiFetch(`/tasks/${taskId}`, {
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

    function handleCreateColumn(e) {
        e.preventDefault();

        if (!selectedProjectId || !newColumnName.trim()) {
            return;
        }

        setColumnSubmitting(true);
        setError(null);

        apiFetch(`/projects/${selectedProjectId}/columns`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ name: newColumnName.trim() }),
        })
            .then(function (res) {
                return res.json().then(function (data) {
                    return { res: res, data: data };
                });
            })
            .then(function (_ref6) {
                var res = _ref6.res;
                var data = _ref6.data;

                if (!res.ok) {
                    throw new Error(data.error || 'Impossible de créer la colonne');
                }

                setNewColumnName('');
                setShowAddColumn(false);
                return fetchProjectDetails(selectedProjectId);
            })
            .catch(function (err) {
                setError(err.message);
            })
            .finally(function () {
                setColumnSubmitting(false);
            });
    }

    function startEditColumn(column) {
        setEditingColumnId(column.id);
        setEditingColumnName(column.name);
    }

    function cancelEditColumn() {
        setEditingColumnId(null);
        setEditingColumnName('');
    }

    function handleRenameColumn(e) {
        if (e && e.preventDefault) {
            e.preventDefault();
        }

        if (!editingColumnId || !editingColumnName.trim()) {
            cancelEditColumn();
            return;
        }

        var columnId = editingColumnId;
        var trimmedName = editingColumnName.trim();

        setError(null);

        apiFetch(`/columns/${columnId}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ name: trimmedName }),
        })
            .then(function (res) {
                return res.json().then(function (data) {
                    return { res: res, data: data };
                });
            })
            .then(function (_ref7) {
                var res = _ref7.res;
                var data = _ref7.data;

                if (!res.ok) {
                    throw new Error(data.error || 'Impossible de renommer la colonne');
                }

                setSelectedProject(function (currentProject) {
                    if (!currentProject) {
                        return currentProject;
                    }

                    return {
                        ...currentProject,
                        columns: (currentProject.columns || []).map(function (c) {
                            return c.id === columnId ? { ...c, name: trimmedName } : c;
                        }),
                    };
                });
            })
            .catch(function (err) {
                setError(err.message);
            })
            .finally(function () {
                cancelEditColumn();
            });
    }

    function requestDeleteColumn(columnId, cascade) {
        var path = cascade
            ? `/columns/${columnId}?cascade=true`
            : `/columns/${columnId}`;

        return apiFetch(path, {
            method: 'DELETE',
        });
    }

    function parseDeleteColumnError(res) {
        return res.json().catch(function () {
            return {};
        }).then(function (data) {
            throw new Error(data.error || 'Impossible de supprimer la colonne');
        });
    }

    function handleDeleteColumn(columnId) {
        setError(null);

        var columns = (selectedProject && selectedProject.columns) || [];
        var column = columns.find(function (c) { return c.id === columnId; });
        var taskCount = column && Array.isArray(column.tasks) ? column.tasks.length : 0;
        var cascade = false;

        if (columns.length > 1 && taskCount > 0) {
            var confirmMessage = taskCount === 1
                ? `La colonne « ${column.name} » contient 1 tâche. Voulez-vous supprimer cette colonne ainsi que cette tâche ?`
                : `La colonne « ${column.name} » contient ${taskCount} tâches. Voulez-vous supprimer cette colonne ainsi que toutes ses tâches ?`;

            if (!window.confirm(confirmMessage)) {
                return;
            }

            cascade = true;
        }

        requestDeleteColumn(columnId, cascade)
            .then(function (res) {
                if (!res.ok && res.status === 409 && !cascade) {
                    var confirmedCascade = window.confirm(
                        'Cette colonne contient des tâches. Voulez-vous la supprimer ainsi que toutes ses tâches ?',
                    );

                    if (!confirmedCascade) {
                        return fetchProjectDetails(selectedProjectId);
                    }

                    return requestDeleteColumn(columnId, true).then(function (retryRes) {
                        if (!retryRes.ok) {
                            return parseDeleteColumnError(retryRes);
                        }

                        return fetchProjectDetails(selectedProjectId);
                    });
                }

                if (!res.ok) {
                    return parseDeleteColumnError(res);
                }

                return fetchProjectDetails(selectedProjectId);
            })
            .catch(function (err) {
                setError(err.message);
            });
    }

    function handleColumnDragStart(e, columnId) {
        setDraggedColumnId(columnId);
        e.dataTransfer.effectAllowed = 'move';
        e.stopPropagation();
        e.dataTransfer.setData(
            'application/x-kanban-column',
            columnId,
        );
    }

    function handleColumnDragEnd() {
        setDraggedColumnId(null);
        setColumnDragOverId(null);
    }

    function handleColumnDragOver(e, columnId) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';

        if (columnDragOverId !== columnId) {
            setColumnDragOverId(columnId);
        }
    }

    function handleColumnDragLeave(columnId) {
        setColumnDragOverId(function (current) {
            return current === columnId ? null : current;
        });
    }

    function computeReorderedColumnIds(draggedId, targetId) {
        var currentIds = (selectedProject.columns || []).map(function (c) { return c.id; });
        var fromIndex = currentIds.indexOf(draggedId);
        var toIndex = currentIds.indexOf(targetId);

        if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
            return null;
        }

        var reordered = currentIds.slice();
        reordered.splice(fromIndex, 1);
        reordered.splice(toIndex, 0, draggedId);
        return reordered;
    }

    function persistColumnOrder(reorderedIds) {
        if (!reorderedIds) {
            return;
        }

        setError(null);
        setSelectedProject(function (currentProject) {
            if (!currentProject) {
                return currentProject;
            }

            var columnsById = {};
            (currentProject.columns || []).forEach(function (c) { columnsById[c.id] = c; });

            return {
                ...currentProject,
                columns: reorderedIds.map(function (id) { return columnsById[id]; }),
            };
        });

        apiFetch(`/projects/${selectedProjectId}/columns/reorder`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ columnIds: reorderedIds }),
        })
            .then(function (res) {
                return res.json().catch(function () { return {}; }).then(function (data) {
                    return { res: res, data: data };
                });
            })
            .then(function (_ref8) {
                var res = _ref8.res;
                var data = _ref8.data;

                if (!res.ok) {
                    throw new Error(data.error || 'Impossible de réordonner les colonnes');
                }
            })
            .catch(function (err) {
                setError(err.message);
                fetchProjectDetails(selectedProjectId);
            });
    }

    function handleMoveColumnByStep(columnId, step) {
        var currentIds = (selectedProject.columns || []).map(function (c) { return c.id; });
        var fromIndex = currentIds.indexOf(columnId);
        if (fromIndex === -1) {
            return;
        }

        var toIndex = fromIndex + step;
        if (toIndex < 0 || toIndex >= currentIds.length) {
            return;
        }

        var targetId = currentIds[toIndex];
        var reorderedIds = computeReorderedColumnIds(columnId, targetId);
        persistColumnOrder(reorderedIds);
    }

    function handleColumnDrop(e, targetColumnId) {
        e.preventDefault();

        var sourceColumnId =
            e.dataTransfer.getData(
                'application/x-kanban-column',
            );

        if (!sourceColumnId) {
            return;
        }

        e.stopPropagation();

        setColumnDragOverId(null);
        setDraggedColumnId(null);

        if (!sourceColumnId || sourceColumnId === targetColumnId) {
            return;
        }

        var reorderedIds = computeReorderedColumnIds(sourceColumnId, targetColumnId);
        persistColumnOrder(reorderedIds);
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

    function getVisibleTasks(column, columnIndex) {
        var completed = getColumnTone(column.name, columnIndex) === 'done';
        var visibleTasks = (column.tasks || []).filter(function (task) {
            return (!priorityFilter || (task.priority || 'MEDIUM').toUpperCase() === priorityFilter) && (!hideCompleted || !completed);
        });

        return visibleTasks.sort(function (first, second) {
            if (taskSort === 'priority') {
                var order = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
                return (order[(first.priority || 'MEDIUM').toUpperCase()] || 2) - (order[(second.priority || 'MEDIUM').toUpperCase()] || 2);
            }
            if (taskSort === 'dueDate') {
                return new Date(first.due_date || '9999-12-31').getTime() - new Date(second.due_date || '9999-12-31').getTime();
            }
            return 0;
        });
    }

    function getMemberLabel(member) {
        return member.displayName || member.display_name || member.email || member.id;
    }

    function openMembersModal() {
        setMembersError(null);
        setMembersMessage(null);
        setInvitationEmail('');
        setShowMembersModal(true);
    }

    function handleInviteMember(event) {
        event.preventDefault();

        var normalizedEmail = invitationEmail.trim().toLowerCase();

        if (!normalizedEmail) {
            setMembersError('L’adresse e-mail est obligatoire.');
            return;
        }

        setInvitationSubmitting(true);
        setMembersError(null);
        setMembersMessage(null);

        apiFetch(`/projects/${selectedProjectId}/invitations`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                email: normalizedEmail,
                role: 'EDITOR',
            }),
        })
            .then(function (res) {
                return res.json().catch(function () { return {}; }).then(function (data) {
                    return { res: res, data: data };
                });
            })
            .then(function (result) {
                if (!result.res.ok) {
                    throw new Error(result.data.error || 'Impossible d’envoyer l’invitation');
                }

                setInvitationEmail('');
                setMembersMessage(`Invitation envoyée à ${normalizedEmail}.`);
            })
            .catch(function (err) {
                setMembersError(err.message);
            })
            .finally(function () {
                setInvitationSubmitting(false);
            });
    }

    function handleRemoveMember(member) {
        if (!window.confirm(`Retirer ${getMemberLabel(member)} du projet ?`)) {
            return;
        }

        setRemovingMemberId(member.id);
        setMembersError(null);
        setMembersMessage(null);

        apiFetch(`/projects/${selectedProjectId}/members/${member.id}`, {
            method: 'DELETE',
        })
            .then(function (res) {
                if (!res.ok) {
                    return res.json().catch(function () { return {}; }).then(function (data) {
                        throw new Error(data.error || 'Impossible de retirer ce membre');
                    });
                }

                setMembersMessage(`${getMemberLabel(member)} a été retiré du projet.`);
                return fetchProjectDetails(selectedProjectId);
            })
            .catch(function (err) {
                setMembersError(err.message);
            })
            .finally(function () {
                setRemovingMemberId(null);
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
                            <h2 className="h6 font-weight-bold m-0">
                                <i className="fas fa-th-large text-info mr-1"></i> Tableau du projet
                            </h2>
                            {detailLoading && <Spinner animation="border" size="sm" />}
                        </div>

                        {!selectedProject ? (
                            <div className="text-muted text-center py-5">
                                Sélectionnez un projet à gauche pour afficher son tableau.
                            </div>
                        ) : (
                            <div className="kanban-board-shell">
                                <div className="mb-3 p-3 bg-light rounded d-flex justify-content-between align-items-center">
                                    <div>
                                        <h3 className="h5 font-weight-bold m-0">{selectedProject.name}</h3>
                                        {selectedProject.description && (
                                            <p className="text-muted small m-0 mt-1">{selectedProject.description}</p>
                                        )}
                                    </div>

                                    <Button
                                        variant="outline-primary"
                                        size="sm"
                                        onClick={openMembersModal}
                                    >
                                        <i className="fas fa-users mr-1"></i>
                                        Membres ({projectMembers.length})
                                    </Button>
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
                                        setTaskPriority('MEDIUM');
                                        setTaskDueDate('');
                                        setTaskAssignee('');
                                    }}
                                >
                                    Ajouter une tâche
                                </Button>

                                <div className="kanban-board-controls mb-3 p-3">
                                    <Form.Group className="mb-0" controlId="kanban-filter-priority">
                                        <Form.Label className="small font-weight-bold">
                                            Priorité
                                        </Form.Label>

                                        <Form.Control
                                            as="select"
                                            size="sm"
                                            value={priorityFilter}
                                            onChange={function (event) {
                                                setPriorityFilter(
                                                    event.target.value,
                                                );
                                            }}
                                        >
                                            <option value="">
                                                Toutes les priorités
                                            </option>

                                            {PRIORITY_OPTIONS.map(
                                                function (option) {
                                                    return (
                                                        <option
                                                            key={option.value}
                                                            value={option.value}
                                                        >
                                                            {option.label}
                                                        </option>
                                                    );
                                                },
                                            )}

                                            <option value="HIGH">
                                                Haute
                                            </option>
                                        </Form.Control>
                                    </Form.Group>

                                    <Form.Group className="mb-0" controlId="kanban-sort-order">
                                        <Form.Label className="small font-weight-bold">
                                            Trier par
                                        </Form.Label>

                                        <Form.Control
                                            as="select"
                                            size="sm"
                                            value={taskSort}
                                            onChange={function (event) {
                                                setTaskSort(
                                                    event.target.value,
                                                );
                                            }}
                                        >
                                            <option value="created">
                                                Ordre de création
                                            </option>
                                            <option value="priority">
                                                Priorité
                                            </option>
                                            <option value="dueDate">
                                                Échéance
                                            </option>
                                        </Form.Control>
                                    </Form.Group>
                                </div>

                                <div className="kanban-board-row">
                                    {(selectedProject.columns || []).map(function (column, index) {
                                        return (
                                            <div
                                                key={column.id}
                                                className={`kanban-col-wrapper ${columnDragOverId === column.id ? 'kanban-col-drag-over' : ''}`}
                                                onDragOver={function (e) { return handleColumnDragOver(e, column.id); }}
                                                onDragLeave={function () { return handleColumnDragLeave(column.id); }}
                                                onDrop={function (e) { return handleColumnDrop(e, column.id); }}
                                            >
                                                <div className={`kanban-col kanban-col-${getColumnTone(column.name, index)} ${draggedColumnId === column.id ? 'kanban-col-dragging' : ''}`}>
                                                    <div className="kanban-col-title">
                                                        {editingColumnId === column.id ? (
                                                            <Form.Control
                                                                size="sm"
                                                                autoFocus
                                                                className="kanban-col-rename-input mr-2"
                                                                value={editingColumnName}
                                                                onChange={function (e) { return setEditingColumnName(e.target.value); }}
                                                                onBlur={handleRenameColumn}
                                                                onKeyDown={function (e) {
                                                                    if (e.key === 'Enter') {
                                                                        e.preventDefault();
                                                                        handleRenameColumn(e);
                                                                    } else if (e.key === 'Escape') {
                                                                        cancelEditColumn();
                                                                    }
                                                                }}
                                                            />
                                                        ) : (
                                                            <span
                                                                className="kanban-col-drag-handle"
                                                                draggable
                                                                onDragStart={function (e) { return handleColumnDragStart(e, column.id); }}
                                                                onDragEnd={handleColumnDragEnd}
                                                                title="Glisser pour réordonner la colonne"
                                                            >
                                                                <i className="fas fa-grip-vertical kanban-col-grip"></i>
                                                                {column.name}
                                                            </span>
                                                        )}

                                                        <div className="kanban-col-title-actions">
                                                            <Badge variant="secondary" className="mr-1" aria-label={`${(column.tasks || []).length} tâches`}>{(column.tasks || []).length}</Badge>
                                                            {editingColumnId !== column.id && (
                                                                <React.Fragment>
                                                                    <Button
                                                                        size="sm"
                                                                        variant="light"
                                                                        className="kanban-col-action-btn"
                                                                        title="Déplacer la colonne vers la gauche"
                                                                        aria-label={`Déplacer la colonne ${column.name} vers la gauche`}
                                                                        disabled={index === 0}
                                                                        onClick={function () { return handleMoveColumnByStep(column.id, -1); }}
                                                                    >
                                                                        <i className="fas fa-arrow-left fa-xs" aria-hidden="true"></i>
                                                                    </Button>
                                                                    <Button
                                                                        size="sm"
                                                                        variant="light"
                                                                        className="kanban-col-action-btn mr-1"
                                                                        title="Déplacer la colonne vers la droite"
                                                                        aria-label={`Déplacer la colonne ${column.name} vers la droite`}
                                                                        disabled={index === (selectedProject.columns || []).length - 1}
                                                                        onClick={function () { return handleMoveColumnByStep(column.id, 1); }}
                                                                    >
                                                                        <i className="fas fa-arrow-right fa-xs" aria-hidden="true"></i>
                                                                    </Button>
                                                                    <Button
                                                                        size="sm"
                                                                        variant="light"
                                                                        className="kanban-col-action-btn"
                                                                        title="Renommer la colonne"
                                                                        aria-label={`Renommer la colonne : ${column.name}`}
                                                                        onClick={function () { return startEditColumn(column); }}
                                                                    >
                                                                        <i className="fas fa-pen fa-xs" aria-hidden="true"></i>
                                                                    </Button>
                                                                    <Button
                                                                        size="sm"
                                                                        variant="light"
                                                                        className="kanban-col-action-btn kanban-col-delete"
                                                                        title="Supprimer la colonne"
                                                                        aria-label={`Supprimer la colonne : ${column.name}`}
                                                                        onClick={function () { return handleDeleteColumn(column.id); }}
                                                                    >
                                                                        <i className="fas fa-trash-alt fa-xs" aria-hidden="true"></i>
                                                                    </Button>
                                                                </React.Fragment>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div
                                                        className={
                                                            `kanban-col-content ` +
                                                            `${dragOverColumnId === column.id
                                                                ? 'kanban-col-content-drag-over'
                                                                : ''}`
                                                        }
                                                        onDragOver={function (event) {
                                                            handleTaskColumnDragOver(
                                                                event,
                                                                column.id,
                                                            );
                                                        }}
                                                        onDragLeave={function (event) {
                                                            handleTaskColumnDragLeave(
                                                                event,
                                                                column.id,
                                                            );
                                                        }}
                                                        onDrop={function (event) {
                                                            handleTaskColumnDrop(
                                                                event,
                                                                column,
                                                            );
                                                        }}
                                                    >
                                                        {getVisibleTasks(column, index).length === 0 ? (
                                                            <div
                                                                className="text-muted text-center small mt-3"
                                                            >
                                                                Aucune tâche
                                                            </div>
                                                        ) : (
                                                            getVisibleTasks(column, index).map(
                                                                function (task) {
                                                                    return (
                                                                        <TaskCard
                                                                            key={task.id}
                                                                            task={task}
                                                                            completed={
                                                                                getColumnTone(
                                                                                    column.name,
                                                                                    index,
                                                                                ) === 'done'
                                                                            }
                                                                            columnId={column.id}
                                                                            columns={
                                                                                selectedProject.columns ||
                                                                                []
                                                                            }
                                                                            assigneeOptions={
                                                                                assigneeOptions
                                                                            }
                                                                            dragging={
                                                                                draggedTaskId ===
                                                                                task.id
                                                                            }
                                                                            onDragStart={function (
                                                                                event,
                                                                            ) {
                                                                                handleTaskDragStart(
                                                                                    event,
                                                                                    task,
                                                                                );
                                                                            }}
                                                                            onDragEnd={
                                                                                handleTaskDragEnd
                                                                            }
                                                                            onEdit={openEditTask}
                                                                            onDelete={
                                                                                handleDeleteTask
                                                                            }
                                                                            onMove={
                                                                                handleUpdateTaskStatus
                                                                            }
                                                                        />
                                                                    );
                                                                },
                                                            )
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}

                                    <div className="kanban-add-column-wrapper">
                                        {showAddColumn ? (
                                            <Form onSubmit={handleCreateColumn} className="kanban-add-column-form">
                                                <Form.Control
                                                    size="sm"
                                                    autoFocus
                                                    className="mb-2"
                                                    placeholder="Nom de la colonne"
                                                    value={newColumnName}
                                                    onChange={function (e) { return setNewColumnName(e.target.value); }}
                                                    onKeyDown={function (e) {
                                                        if (e.key === 'Escape') {
                                                            setShowAddColumn(false);
                                                            setNewColumnName('');
                                                        }
                                                    }}
                                                />
                                                <div className="d-flex gap-2">
                                                    <Button
                                                        size="sm"
                                                        variant="primary"
                                                        type="submit"
                                                        disabled={columnSubmitting || !newColumnName.trim()}
                                                    >
                                                        {columnSubmitting ? 'Ajout...' : 'Ajouter'}
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="outline-secondary"
                                                        type="button"
                                                        onClick={function () { setShowAddColumn(false); setNewColumnName(''); }}
                                                    >
                                                        Annuler
                                                    </Button>
                                                </div>
                                            </Form>
                                        ) : (
                                            <button
                                                type="button"
                                                className="kanban-add-column-trigger"
                                                onClick={function () { return setShowAddColumn(true); }}
                                            >
                                                <i className="fas fa-plus mr-2"></i> Ajouter une colonne
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                </Card>
            </div>

            {showCreateTask && (
                <div className="project-popup-backdrop" onClick={function () { return setShowCreateTask(false); }}>
                    <Card
                        className="project-popup-card p-4"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="create-task-modal-title"
                        onClick={function (e) { return e.stopPropagation(); }}
                    >
                        <div className="d-flex justify-content-between align-items-center mb-3">
                            <h2 id="create-task-modal-title" className="h6 font-weight-bold m-0">Ajouter une tâche</h2>
                            <Button
                                size="sm"
                                variant="link"
                                className="p-0 text-muted"
                                aria-label="Fermer la boîte de dialogue d'ajout de tâche"
                                onClick={function () { return setShowCreateTask(false); }}
                            >
                                <i className="fas fa-times" aria-hidden="true"></i>
                            </Button>
                        </div>

                        <Form onSubmit={handleCreateTask}>
                            <Form.Group className="mb-3" controlId="create-task-title">
                                <Form.Label className="small font-weight-bold">Titre de la tâche</Form.Label>
                                <Form.Control
                                    type="text"
                                    required
                                    placeholder="Titre de la tâche *"
                                    value={taskTitle}
                                    onChange={function (e) { return setTaskTitle(e.target.value); }}
                                />
                            </Form.Group>
                            <Form.Group className="mb-3" controlId="create-task-description">
                                <Form.Label className="small font-weight-bold">Description</Form.Label>
                                <Form.Control
                                    as="textarea"
                                    rows="3"
                                    placeholder="Description"
                                    value={taskDescription}
                                    onChange={function (e) { return setTaskDescription(e.target.value); }}
                                />
                            </Form.Group>
                            <Form.Group className="mb-3" controlId="create-task-column">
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
                            <div className="task-form-metadata-row">
                                <Form.Group className="mb-3" controlId="create-task-priority">
                                    <Form.Label className="small font-weight-bold">Priorité</Form.Label>
                                    <Form.Control as="select" value={taskPriority} onChange={function (e) { return setTaskPriority(e.target.value); }}>
                                        {PRIORITY_OPTIONS.map(function (option) { return <option key={option.value} value={option.value}>{option.label}</option>; })}
                                        <option value="HIGH">Haute</option>
                                    </Form.Control>
                                </Form.Group>
                                <Form.Group className="mb-3" controlId="create-task-duedate">
                                    <Form.Label className="small font-weight-bold">Date d'échéance</Form.Label>
                                    <Form.Control type="date" value={taskDueDate} onChange={function (e) { return setTaskDueDate(e.target.value); }} />
                                </Form.Group>
                            </div>
                            <Form.Group className="mb-3" controlId="create-task-assignee">
                                <Form.Label className="small font-weight-bold">Assignée à</Form.Label>
                                <Form.Control as="select" value={taskAssignee} onChange={function (e) { return setTaskAssignee(e.target.value); }}>
                                    <option value="">Non assignée</option>
                                    {assigneeOptions.map(function (assignee) { return <option key={assignee.id} value={assignee.id}>{getMemberLabel(assignee)}</option>; })}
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
                    <Card
                        className="project-popup-card p-4"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="edit-task-modal-title"
                        onClick={function (e) { return e.stopPropagation(); }}
                    >
                        <div className="d-flex justify-content-between align-items-center mb-3">
                            <h2 id="edit-task-modal-title" className="h6 font-weight-bold m-0">Modifier la tâche</h2>
                            <Button
                                size="sm"
                                variant="link"
                                className="p-0 text-muted"
                                aria-label="Fermer la boîte de dialogue de modification de tâche"
                                onClick={function () { return setEditingTask(null); }}
                            >
                                <i className="fas fa-times" aria-hidden="true"></i>
                            </Button>
                        </div>

                        <Form onSubmit={handleUpdateTask}>
                            <Form.Group className="mb-3" controlId="edit-task-title">
                                <Form.Label className="small font-weight-bold">Titre de la tâche</Form.Label>
                                <Form.Control
                                    type="text"
                                    required
                                    placeholder="Titre de la tâche *"
                                    value={taskTitle}
                                    onChange={function (e) { return setTaskTitle(e.target.value); }}
                                />
                            </Form.Group>
                            <Form.Group className="mb-3" controlId="edit-task-description">
                                <Form.Label className="small font-weight-bold">Description</Form.Label>
                                <Form.Control
                                    as="textarea"
                                    rows="3"
                                    placeholder="Description"
                                    value={taskDescription}
                                    onChange={function (e) { return setTaskDescription(e.target.value); }}
                                />
                            </Form.Group>
                            <div className="task-form-metadata-row">
                                <Form.Group className="mb-3" controlId="edit-task-priority">
                                    <Form.Label className="small font-weight-bold">Priorité</Form.Label>
                                    <Form.Control as="select" value={taskPriority} onChange={function (e) { return setTaskPriority(e.target.value); }}>
                                        {PRIORITY_OPTIONS.map(function (option) { return <option key={option.value} value={option.value}>{option.label}</option>; })}
                                        <option value="HIGH">Haute</option>
                                    </Form.Control>
                                </Form.Group>
                                <Form.Group className="mb-3" controlId="edit-task-duedate">
                                    <Form.Label className="small font-weight-bold">Date d'échéance</Form.Label>
                                    <Form.Control type="date" value={taskDueDate} onChange={function (e) { return setTaskDueDate(e.target.value); }} />
                                </Form.Group>
                            </div>
                            <Form.Group className="mb-3" controlId="edit-task-assignee">
                                <Form.Label className="small font-weight-bold">Assignée à</Form.Label>
                                <Form.Control as="select" value={taskAssignee} onChange={function (e) { return setTaskAssignee(e.target.value); }}>
                                    <option value="">Non assignée</option>
                                    {assigneeOptions.map(function (assignee) { return <option key={assignee.id} value={assignee.id}>{getMemberLabel(assignee)}</option>; })}
                                </Form.Control>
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

            {showMembersModal && selectedProject && (
                <div className="project-popup-backdrop" onClick={function () { return setShowMembersModal(false); }}>
                    <Card className="project-popup-card p-4" onClick={function (event) { return event.stopPropagation(); }}>
                        <div className="d-flex justify-content-between align-items-center mb-3">
                            <div>
                                <h6 className="font-weight-bold m-0">Membres du projet</h6>
                                <span className="text-muted small">{selectedProject.name}</span>
                            </div>

                            <Button
                                size="sm"
                                variant="link"
                                className="p-0 text-muted"
                                onClick={function () { return setShowMembersModal(false); }}
                            >
                                <i className="fas fa-times"></i>
                            </Button>
                        </div>

                        {membersError && (
                            <Alert variant="danger" className="py-2 small">
                                {membersError}
                            </Alert>
                        )}

                        {membersMessage && (
                            <Alert variant="success" className="py-2 small">
                                {membersMessage}
                            </Alert>
                        )}

                        {canManageMembers && (
                            <Form onSubmit={handleInviteMember} className="mb-4">
                                <Form.Group className="mb-2">
                                    <Form.Label className="small font-weight-bold">
                                        Inviter un éditeur par e-mail
                                    </Form.Label>
                                    <Form.Control
                                        type="email"
                                        required
                                        placeholder="collegue@exemple.com"
                                        value={invitationEmail}
                                        onChange={function (event) { return setInvitationEmail(event.target.value); }}
                                    />
                                </Form.Group>

                                <Button
                                    type="submit"
                                    variant="primary"
                                    disabled={invitationSubmitting}
                                >
                                    {invitationSubmitting ? 'Envoi en cours…' : 'Envoyer l’invitation'}
                                </Button>
                            </Form>
                        )}

                        <div>
                            <div className="small font-weight-bold mb-2">
                                Membres ayant accès au projet
                            </div>

                            {projectMembers.length === 0 ? (
                                <p className="text-muted small mb-0">
                                    Aucun membre n’est disponible.
                                </p>
                            ) : (
                                projectMembers.map(function (member) {
                                    var memberRole = member.role || (member.id === selectedProject.owner_id ? 'OWNER' : 'EDITOR');
                                    var isOwner = memberRole === 'OWNER';

                                    return (
                                        <div
                                            key={member.id}
                                            className="d-flex justify-content-between align-items-center py-2 border-bottom"
                                        >
                                            <div>
                                                <div className="font-weight-bold small">
                                                    {getMemberLabel(member)}
                                                </div>
                                                {member.displayName && member.email && (
                                                    <div className="text-muted small">{member.email}</div>
                                                )}
                                            </div>

                                            <div className="d-flex align-items-center">
                                                <Badge variant={isOwner ? 'success' : 'secondary'} className="mr-2">
                                                    {isOwner ? 'Propriétaire' : 'Éditeur'}
                                                </Badge>

                                                {canManageMembers && !isOwner && (
                                                    <Button
                                                        size="sm"
                                                        variant="outline-danger"
                                                        disabled={removingMemberId === member.id}
                                                        onClick={function () { return handleRemoveMember(member); }}
                                                    >
                                                        {removingMemberId === member.id ? 'Suppression…' : 'Retirer'}
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </Card>
                </div>
            )}

            {showCreateProject && (
                <div className="project-popup-backdrop" onClick={function () { return setShowCreateProject(false); }}>
                    <Card
                        className="project-popup-card p-4"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="create-project-modal-title"
                        onClick={function (e) { return e.stopPropagation(); }}
                    >
                        <div className="d-flex justify-content-between align-items-center mb-3">
                            <h2 id="create-project-modal-title" className="h6 font-weight-bold m-0">Créer un espace</h2>
                            <Button
                                size="sm"
                                variant="link"
                                className="p-0 text-muted"
                                aria-label="Fermer la boîte de dialogue de création d'espace"
                                onClick={function () { return setShowCreateProject(false); }}
                            >
                                <i className="fas fa-times" aria-hidden="true"></i>
                            </Button>
                        </div>

                        <Form onSubmit={handleCreateProject}>
                            <Form.Group className="mb-3" controlId="create-project-name">
                                <Form.Label className="small font-weight-bold">Nom du projet</Form.Label>
                                <Form.Control
                                    type="text"
                                    required
                                    placeholder="Nom du projet *"
                                    value={name}
                                    onChange={function (e) { return setName(e.target.value); }}
                                />
                            </Form.Group>
                            <Form.Group className="mb-3" controlId="create-project-description">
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
