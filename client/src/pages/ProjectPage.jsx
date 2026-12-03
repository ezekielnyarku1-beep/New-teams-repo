import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import IssuesView from '../components/IssuesView.jsx'
import ProgressRing from '../components/ProgressRing.jsx'
import ProjectFormDialog from '../components/ProjectFormDialog.jsx'
import ProjectSummary from '../components/ProjectSummary.jsx'
import ProjectTree from '../components/ProjectTree.jsx'
import QueryState from '../components/QueryState.jsx'
import { iconProps } from '../lib/icons.js'
import { progressCaption } from '../lib/progress.js'
import { useIsAdmin, useProject } from '../lib/queries.js'

// Placeholder cards while the issues load, in the tree's own layout.
function TreeSkeleton() {
  return (
    <div className="project-tree tree-skeleton" role="status" aria-label="Loading the project's issues">
      <div className="tree-issues">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="tree-row">
            <div className="tree-issue"><span className="skeleton skeleton-line tree-skeleton-line" style={{ width: `${60 - index * 6}%` }} /></div>
          </div>
        ))}
      </div>
      <div className="tree-project-wrap"><div className="tree-project"><span className="skeleton skeleton-line" /><span className="skeleton skeleton-line" /></div></div>
    </div>
  )
}

// A project's issues as a tree map (the default), a list or a board. The Tree view shows the project's details in its
// Project card, so the summary below the header is only shown in the List and Board views.
function ProjectContent({ project }) {
  const isAdmin = useIsAdmin()
  const [editing, setEditing] = useState(false)
  return (
    <>
      <IssuesView
        title={project.archivedAt ? `${project.name} (archived)` : project.name}
        filters={{ project: project.id }}
        teamKey={project.team.key}
        archived={Boolean(project.archivedAt)}
        headerProgress={
          <div className="project-header-progress">
            <ProgressRing done={project.progress.donePercent} inProgress={project.progress.inProgressPercent} size={40} />
            <span>{progressCaption(project.progress)}</span>
          </div>
        }
        summary={<ProjectSummary project={project} />}
        defaultView="tree"
        back={
          <Link to="/projects" className="icon-button" aria-label="Back to Projects" title="Back to Projects">
            <ArrowLeft {...iconProps} />
          </Link>
        }
        tree={(visible, all) => <ProjectTree project={project} issues={visible} allIssues={all} />}
        treeSkeleton={<TreeSkeleton />}
        treeActions={isAdmin && <button type="button" className="button" onClick={() => setEditing(true)}>Edit project</button>}
      />
      {editing && <ProjectFormDialog project={project} onClose={() => setEditing(false)} />}
    </>
  )
}

export default function ProjectPage() {
  const { projectId } = useParams()
  const project = useProject(projectId)
  return (
    <QueryState query={project} label="the project" skeleton="page">
      {data => <ProjectContent key={data.id} project={data} />}
    </QueryState>
  )
}
