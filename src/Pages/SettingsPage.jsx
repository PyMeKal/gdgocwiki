import WikiInfobox from '../components/wiki/WikiInfobox.jsx'

const credits = {
  title: 'Credit',
  placement: 'top',
  fields: [
    { label: 'Frontend', value: ['윤석준'] },
    { label: 'Backend', value: ['박건휘'] },
    { label: 'UI/UX', value: ['배지오'] },
    { label: 'ML/AI, DevRel', value: ['김민정'] },
    { label: 'ML/AI', value: ['김승우'] },
    {
      label: 'Special Thanks to',
      value: [{ tag: 'a', href: 'https://gdgoc.yonsei.ac.kr/ko', children: ['GDGoC Yonsei'] }],
    },
  ],
}

export default function SettingsPage() {
  return (
    <main id="main" className="container form-page settings-page">
      <title>설정 · 대화위키</title>
      <h1>설정</h1>
      <WikiInfobox infobox={credits} />
    </main>
  )
}
