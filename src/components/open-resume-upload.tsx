import { ResumeDialog } from "./resume-welcome";

export function OpenResumeUpload({ className = "btn-primary" }: { className?: string }) {
  return <ResumeDialog trigger={className} />;
}
