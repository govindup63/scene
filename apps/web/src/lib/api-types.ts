// Names the web client uses for the contract types defined in @scene/shared.
import type { MeResponse } from "@scene/shared";

export type {
	AdminSettings as InstanceSettings,
	AdminUser,
	Board,
	Character,
	CreateCharacterRequest,
	CreateInvitationRequest,
	CreateProjectRequest,
	ErrorResponse as ErrorBody,
	FileInfo as UploadedFile,
	InstanceInfo as Instance,
	Invitation,
	InvitationInfo as InvitationPreview,
	InvitationRole as InvitableRole,
	Member,
	Project,
	ProjectFormat,
	ProjectSummary,
	ResetLinkResponse as ResetLink,
	SignupMode,
	StatelessMessage as ProjectMessage,
	UpdateBoardRequest,
	UpdateCharacterRequest,
	UpdateProjectRequest,
	UpdateSettingsRequest,
	UpdateUserRequest,
} from "@scene/shared";

export type Me = MeResponse["user"];
