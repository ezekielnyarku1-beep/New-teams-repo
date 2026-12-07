import { useParams } from 'react-router'
import IssuesView from '../components/IssuesView.jsx'
import ProjectTree, { TreeSkeleton } from '../components/ProjectTree.jsx'
import QueryState from '../components/QueryState.jsx'
import { useTeam } from '../lib/queries.js'

export default function TeamIssuesPage() {
  const { teamKey } = useParams()
  const team = useTeam(teamKey)

  return (
    <QueryState query={team} label="the team" skeleton="page">
      {data => (
        <IssuesView
          key={data.key}
          title={data.name}
          filters={{ team: data.key }}
          teamKey={data.key}
          tree={(visible, all) => <ProjectTree team={data} issues={visible} allIssues={all} />}
          treeSkeleton={<TreeSkeleton label="Loading the team's issues" />}
        />
      )}
    </QueryState>
  )
}
