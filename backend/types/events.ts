export type DomainEventType = 'TaskAssigned';

export interface DomainEvent {
    type: DomainEventType;
    taskId: string;
    correlationId: string;
    occurredAt?: string | null;
    socketId?: string | null;
    meta?: Record<string, unknown> | null;
}

export interface TaskAssignedEvent extends DomainEvent {
    type: 'TaskAssigned';
    assigneeId?: string | null;
    assignedBy?: string | null;
    previousAssigneeId?: string | null;
    projectId?: string | null;
}
