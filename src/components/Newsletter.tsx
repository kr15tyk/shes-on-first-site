import InstagramLink from './InstagramLink'

export default function Newsletter() {
  return (
    <section className="section" id="newsletter">
      <div className="container">
        <div className="newsletter panel">
          <div className="newsletter-copy">
            <span className="eyebrow">The Rundown</span>
            <h2>Never miss a first.</h2>
            <p className="muted">
              Follow She&rsquo;s On First for new player profiles and women&rsquo;s baseball updates.
            </p>
          </div>
          <InstagramLink className="btn btn-ghost" label="Follow on Instagram" />
        </div>
      </div>
    </section>
  )
}
