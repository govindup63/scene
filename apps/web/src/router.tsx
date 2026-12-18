import { Navigate, Route, Routes } from "react-router";
import { AppShell } from "./components/AppShell";
import { NotFound } from "./components/NotFound";
import { AdminPage } from "./features/admin/AdminPage";
import { RequireAuth } from "./features/auth/RequireAuth";
import { ResetPasswordPage } from "./features/auth/ResetPasswordPage";
import { SignInPage } from "./features/auth/SignInPage";
import { SignUpPage } from "./features/auth/SignUpPage";
import { DeskPage } from "./features/desk/DeskPage";
import { PageEditor } from "./features/page/PageEditor";
import { AcceptInvitePage } from "./features/projects/AcceptInvitePage";
import { ProjectLayout } from "./features/projects/ProjectLayout";
import { ProjectSettingsPage } from "./features/projects/ProjectSettingsPage";
import { ProjectsPage } from "./features/projects/ProjectsPage";

export function AppRoutes() {
	return (
		<Routes>
			<Route path="/sign-in" element={<SignInPage />} />
			<Route path="/sign-up" element={<SignUpPage />} />
			<Route path="/reset/:token" element={<ResetPasswordPage />} />
			<Route path="/invite/:token" element={<AcceptInvitePage />} />
			<Route element={<RequireAuth />}>
				<Route element={<AppShell />}>
					<Route index element={<ProjectsPage />} />
					<Route path="admin" element={<AdminPage />} />
					<Route path="p/:projectId" element={<ProjectLayout />}>
						<Route index element={<Navigate to="script" replace />} />
						<Route path="script" element={<PageEditor />} />
						<Route path="desk" element={<DeskPage />} />
						<Route path="desk/:boardId" element={<DeskPage />} />
						<Route path="settings" element={<ProjectSettingsPage />} />
					</Route>
					<Route path="*" element={<NotFound />} />
				</Route>
			</Route>
		</Routes>
	);
}
