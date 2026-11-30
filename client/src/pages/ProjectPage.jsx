import { useParams } from 'react-router'
import IssuesView from '../components/IssuesView.jsx'
import ProgressRing from '../components/ProgressRing.jsx'
import ProjectSummary from '../components/ProjectSummary.jsx'
import QueryState from '../components/QueryState.jsx'
import { progressCaption } from '../lib/progress.js'
import { useProject } from '../lib/queries.js'

export default function ProjectPage() {
  const { projectId } = useParams()
  const project = useProject(projectId)

  return (
    <QueryState query={project} label="the project" skeleton="page">
      {data => (
        <IssuesView
          key={data.id}
          title={data.archivedAt ? `${data.name} (archived)` : data.name}
          filters={{ project: data.id }}
          teamKey={data.team.key}
          archived={Boolean(data.archivedAt)}
          headerProgress={
            <div className="project-header-progress">
              <ProgressRing done={data.progress.donePercent} inProgress={data.progress.inProgressPercent} size={40} />
              <span>{progressCaption(data.progress)}</span>
            </div>
          }
          summary={<ProjectSummary project={data} />}
        />
      )}
    </QueryState>
  )
}
