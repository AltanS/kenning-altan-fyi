import { useParams } from 'react-router';

import { NoteScreen } from '#app/components/notebook/note-screen';

export default function NoteRoute() {
  const { id = '' } = useParams();
  return <NoteScreen key={id} id={id} />;
}
