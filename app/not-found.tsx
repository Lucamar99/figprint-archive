import Link from "next/link";
export default function NotFound() {
  return (<div className="empty"><h1>Model not found</h1>
    <p>This page does not exist in the archive (yet).</p>
    <p><Link className="btn" href="/">Search the archive</Link></p></div>);
}
