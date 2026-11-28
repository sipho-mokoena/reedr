import { AlertCircle, Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

export interface NoticeAlertProps {
  level: "notice" | "error";
  message: string;
}

export function NoticeAlert({ level, message }: NoticeAlertProps) {
  return (
    <Alert
      variant={level === "error" ? "destructive" : "default"}
      role={level === "error" ? "alert" : "status"}
    >
      {level === "error" ? <AlertCircle /> : <Info />}
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
