export type TodoStatus = "todo" | "doing" | "done";
export type Todo = { id: number; body: string; status: TodoStatus; position: number; done_at: string | null; created_at: string | null };
export type TodoList = { data: Todo[]; meta: { statuses: Record<TodoStatus, string>; done_total: number } };
export const todoStatuses: TodoStatus[] = ["todo", "doing", "done"];
