import { notFound } from "next/navigation";

// Retired route: the control dashboard moved to a private path.
// This stub exists because snapshot pushes cannot delete remote files.
export default function AdminPage() {
  notFound();
}
