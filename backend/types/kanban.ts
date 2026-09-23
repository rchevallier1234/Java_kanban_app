
export interface User {
    id: string; // UUID
    email: string;
    password_hash?: string;
    created_at: string | Date;
}

export interface Project {
    id: string; // UUID
    name: string;
    description: string | null;
    owner_id: string; // foreign key to User
    created_at: string | Date;
    updated_at: string | Date;
}

export interface Column {
    id: string; // UUID
    project_id: string; // foreign key to Project with cascade delete
    name: string;
    order_index: number;
    created_at: string | Date;
}

export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface Task {
    id: string; // UUID
    column_id: string; // foreign key to Column
    project_id: string; // foreign key to Project
    title: string;
    description: string | null;
    priority: TaskPriority;
    due_date: string | Date | null;
    assigned_to: string | null; // foreign key to User
    created_at: string | Date;
    updated_at: string | Date;
}

export const DEFAULT_KANBAN_COLUMNS = ['To Do', 'In Progress', 'Done'] as const;

export type DefaultColumnName = typeof DEFAULT_KANBAN_COLUMNS[number];

/**
 * Input DTO interfaces for creation and updates.
 */
export interface CreateUserInput {
    id?: string;
    email: string;
    password?: string;
}

export interface CreateProjectInput {
    id?: string;
    name: string;
    description?: string | null;
    owner_id: string;
    withDefaultColumns?: boolean;
}

export interface CreateColumnInput {
    id?: string;
    project_id: string;
    name: string;
    order_index?: number;
}

export interface CreateTaskInput {
    id?: string;
    column_id: string;
    project_id: string;
    title: string;
    description?: string | null;
    priority?: TaskPriority;
    due_date?: string | Date | null;
    dueDate?: string | Date | null;
    assigned_to?: string | null;
    assignedTo?: string | null;
}

export interface UpdateProjectInput {
    name?: string;
    description?: string | null;
}

export interface UpdateColumnInput {
    name?: string;
    order_index?: number;
}

export interface UpdateTaskInput {
    column_id?: string;
    title?: string;
    description?: string | null;
    priority?: TaskPriority;
    due_date?: string | Date | null;
    dueDate?: string | Date | null;
    assigned_to?: string | null;
    assignedTo?: string | null;
}
