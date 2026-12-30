import { titled } from "@/i18n/server";
import { TasksView } from "./_components/tasks-view";

export const generateMetadata = titled("Tasks");

export default function Page() {
  return <TasksView />;
}
