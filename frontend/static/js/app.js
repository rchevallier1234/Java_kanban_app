const API_URL = 'http://localhost:3000';

function handleResponse(response) {
    if (response.status === 401) {
        window.location.replace('/login.html');
        throw new Error('Authentication required');
    }

    if (!response.ok) {
        throw new Error(
            `Request failed with status ${response.status}`,
        );
    }

    return response;
}

function App() {
    const { Container, Row, Col } = ReactBootstrap;

    return (
        <Container>
            <Row>
                <Col md={{ offset: 3, span: 6 }}>
                    <TodoListCard />
                </Col>
            </Row>
        </Container>
    );
}

function TodoListCard() {
    const [items, setItems] = React.useState(null);

    React.useEffect(() => {
        fetch(`${API_URL}/items`, {
            credentials: 'include',
        })
            .then(handleResponse)
            .then(response => response.json())
            .then(setItems)
            .catch(error => {
                if (error.message !== 'Authentication required') {
                    console.error('Unable to load items:', error);
                }
            });
    }, []);

    const onNewItem = React.useCallback(newItem => {
        setItems(currentItems => [
            ...currentItems,
            newItem,
        ]);
    }, []);

    const onItemUpdate = React.useCallback(updatedItem => {
        setItems(currentItems => {
            const index = currentItems.findIndex(
                item => item.id === updatedItem.id,
            );

            return [
                ...currentItems.slice(0, index),
                updatedItem,
                ...currentItems.slice(index + 1),
            ];
        });
    }, []);

    const onItemRemoval = React.useCallback(removedItem => {
        setItems(currentItems => {
            const index = currentItems.findIndex(
                item => item.id === removedItem.id,
            );

            return [
                ...currentItems.slice(0, index),
                ...currentItems.slice(index + 1),
            ];
        });
    }, []);

    if (items === null) {
        return 'Loading...';
    }

    return (
        <React.Fragment>
            <AddItemForm onNewItem={onNewItem} />

            {items.length === 0 && (
                <p className="text-center">
                    No items yet! Add one above!
                </p>
            )}

            {items.map(item => (
                <ItemDisplay
                    item={item}
                    key={item.id}
                    onItemUpdate={onItemUpdate}
                    onItemRemoval={onItemRemoval}
                />
            ))}
        </React.Fragment>
    );
}

function AddItemForm({ onNewItem }) {
    const {
        Form,
        InputGroup,
        Button,
    } = ReactBootstrap;

    const [newItem, setNewItem] = React.useState('');
    const [submitting, setSubmitting] =
        React.useState(false);

    const submitNewItem = event => {
        event.preventDefault();

        if (!newItem.trim() || submitting) {
            return;
        }

        setSubmitting(true);

        fetch(`${API_URL}/items`, {
            method: 'POST',
            credentials: 'include',
            body: JSON.stringify({
                name: newItem.trim(),
            }),
            headers: {
                'Content-Type': 'application/json',
            },
        })
            .then(handleResponse)
            .then(response => response.json())
            .then(item => {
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
                    onChange={event =>
                        setNewItem(event.target.value)
                    }
                    type="text"
                    placeholder="New Item"
                    aria-describedby="basic-addon1"
                    disabled={submitting}
                />

                <InputGroup.Append>
                    <Button
                        type="submit"
                        variant="success"
                        disabled={
                            !newItem.trim() || submitting
                        }
                        className={
                            submitting ? 'disabled' : ''
                        }
                    >
                        {submitting
                            ? 'Adding...'
                            : 'Add Item'}
                    </Button>
                </InputGroup.Append>
            </InputGroup>
        </Form>
    );
}

function ItemDisplay({
    item,
    onItemUpdate,
    onItemRemoval,
}) {
    const {
        Container,
        Row,
        Col,
        Button,
    } = ReactBootstrap;

    const toggleCompletion = () => {
        fetch(`${API_URL}/items/${item.id}`, {
            method: 'PUT',
            credentials: 'include',
            body: JSON.stringify({
                name: item.name,
                completed: !item.completed,
            }),
            headers: {
                'Content-Type': 'application/json',
            },
        })
            .then(handleResponse)
            .then(response => response.json())
            .then(onItemUpdate)
            .catch(error => {
                if (error.message !== 'Authentication required') {
                    console.error(
                        'Unable to update item:',
                        error,
                    );
                }
            });
    };

    const removeItem = () => {
        fetch(`${API_URL}/items/${item.id}`, {
            method: 'DELETE',
            credentials: 'include',
        })
            .then(handleResponse)
            .then(() => {
                onItemRemoval(item);
            })
            .catch(error => {
                if (error.message !== 'Authentication required') {
                    console.error(
                        'Unable to remove item:',
                        error,
                    );
                }
            });
    };

    return (
        <Container
            fluid
            className={`item ${
                item.completed && 'completed'
            }`}
        >
            <Row>
                <Col xs={1} className="text-center">
                    <Button
                        className="toggles"
                        size="sm"
                        variant="link"
                        onClick={toggleCompletion}
                        aria-label={
                            item.completed
                                ? 'Mark item as incomplete'
                                : 'Mark item as complete'
                        }
                    >
                        <i
                            className={`far ${
                                item.completed
                                    ? 'fa-check-square'
                                    : 'fa-square'
                            }`}
                        />
                    </Button>
                </Col>

                <Col xs={10} className="name">
                    {item.name}
                </Col>

                <Col
                    xs={1}
                    className="text-center remove"
                >
                    <Button
                        size="sm"
                        variant="link"
                        onClick={removeItem}
                        aria-label="Remove Item"
                    >
                        <i className="fa fa-trash text-danger" />
                    </Button>
                </Col>
            </Row>
        </Container>
    );
}

ReactDOM.render(
    <App />,
    document.getElementById('root'),
);