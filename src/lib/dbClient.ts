import { createDatabaseModule } from '@/lib/dbCore';

export {
  DEFAULT_WORKSPACE_ID,
  mapDbPostToPost,
  mapPostToDbPost,
  getAuthoritativeAvatar,
  getResolvedUserId,
  invalidateUserWorkspaceCaches,
  getUserWorkspaceId,
  getUserAccessibleWorkspaceIds,
} from '@/lib/dbCore';

const clientModule = createDatabaseModule();

export const {
  mapDbAccountToAccount,
  mapAccountToDbAccount,
  DatabaseService,
} = clientModule;
