import { Link } from 'react-router-dom'
import Seo from '../components/Seo'

const email = <a href="mailto:baseball@shesonfirst.com">baseball@shesonfirst.com</a>

export default function SiteInfo({ contact = false }: { contact?: boolean }) {
  const title = contact ? "Contact She's On First" : 'Terms of Use'
  return <section className="section container">
    <Seo title={title} path={contact ? '/contact' : '/terms'}
      description={contact ? 'Send corrections, sources and story ideas to the editors.' : 'How to cite our reporting and use materials on this site.'}
      structuredData={contact ? { '@context': 'https://schema.org', '@type': 'ContactPage', name: title, url: 'https://shesonfirst.com/contact' } : undefined} />
    <h1>{title}</h1>
    {contact ? <>
      <p className="page-lede">Email {email} with corrections, story ideas or questions about our coverage.</p>
      <h2>Suggest a correction</h2>
      <p>Include the page link, the detail you’d like us to check and a public source if you have one.</p>
      <p>For questions about using our work, see our <Link to="/terms">terms of use</Link>.</p>
    </> : <>
      <p className="page-lede">She’s On First is an independent publication. We’re unaffiliated with the WPBL.</p>
      <h2>Sharing and reuse</h2>
      <p>You’re welcome to link to our pages. When citing our reporting, credit She’s On First and link to the original page.</p>
      <p>Search indexing is welcome. We do not grant permission to train AI models on our work. For republication requests, email {email}.</p>
      <p>Third-party materials remain subject to their owners’ rights. We can’t grant permission on their behalf.</p>
      <h2>Statistics and corrections</h2>
      <p>Check the dates and sources on each page. Statistics can change as box scores are corrected. Please <Link to="/contact">report errors</Link> so we can review them.</p>
    </>}
  </section>
}
