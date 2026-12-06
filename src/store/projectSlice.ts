import type { Project } from '../modules/projects/projectsTypes';
import type { ZenithSliceCreator } from './types';

export interface ProjectSlice {
    projects: Project[];
    projectsLoading: boolean;
    projectSearchQuery: string;

    setProjects: (projects: Project[]) => void;
    setProjectsLoading: (loading: boolean) => void;
    setProjectSearchQuery: (query: string) => void;
}

export const createProjectSlice: ZenithSliceCreator<ProjectSlice> = (set) => ({
    projects: [],
    projectsLoading: false,
    projectSearchQuery: '',

    setProjects: (projects) => set(() => ({ projects })),
    setProjectsLoading: (loading) => set(() => ({ projectsLoading: loading })),
    setProjectSearchQuery: (query) => set(() => ({ projectSearchQuery: query })),
});
