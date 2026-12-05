"""Writes the sample folder: seven contracts and three notes between a made-up company, Larkspur
Systems, and made-up people. Every name, address and email here is invented; each file says so.
The facts are the ground truth tests/questions.yml checks."""
import docx, os, shutil, sys
root = sys.argv[1]
shutil.rmtree(root, ignore_errors=True)
os.makedirs(f'{root}/contracts/executed'); os.makedirs(f'{root}/notes')
os.chdir(root)
NOTE = 'Fictional sample document for testing. Every name, company and address in it is invented.'

def save_docx(path, title, paras):
    d = docx.Document(); d.add_heading(title, 0)
    for p in paras + [NOTE]:
        if p.startswith('## '): d.add_heading(p[3:], 1)
        else: d.add_paragraph(p)
    d.save(path)

def save_text(path, text):
    open(path, 'w').write(text.rstrip() + '\n\n' + NOTE + '\n')

save_docx('contracts/executed/SAMPLE - Tomas Varga - Contractor Services Agreement - 1 June 2026.docx', 'Contractor Services Agreement', [
 'This Agreement is made on 1 June 2026 between Larkspur Systems Pty Ltd (ACN 123 456 789) ("Larkspur") and Tomas Varga of Sydney, NSW (email tomas.varga@example.com) ("Contractor").',
 '## Services', 'The Contractor will provide software engineering services on the Larkspur scheduling platform at a rate of AUD 1,200 per day.',
 '## Term', 'The engagement starts on 1 June 2026 and continues for 12 months unless terminated on 30 days written notice.',
 '## Restraint of trade', 'During the engagement and for 12 months after it ends, the Contractor must not provide services to any business that develops a competing AI agent platform anywhere in Australia, the United States or the United Kingdom.',
 '## Non-solicitation', 'For 12 months after the engagement ends the Contractor must not solicit any Larkspur employee or client.',
 '## Intellectual property', 'All intellectual property created by the Contractor in performing the Services vests in Larkspur on creation.',
 '## Governing law', 'This Agreement is governed by the laws of New South Wales, Australia.',
 '## Signatures', 'Signed for and on behalf of Larkspur Systems Pty Ltd by Morgan Reyes, Director. Signature: /s/ Morgan Reyes. Date: 1 June 2026.',
 'Signed by the Contractor. Signature: /s/ Tomas Varga. Date: 1 June 2026.'])

save_docx('contracts/SAMPLE - Tomas Varga Advisor Agreement 20260512.docx', 'Advisory Services Agreement', [
 'This Advisory Services Agreement is dated 12 May 2026 and is between Larkspur Systems Pty Ltd and Tomas Varga (tomas.varga@example.com).',
 '## Role', 'Tomas Varga will advise Larkspur on developer relations for four hours a month.',
 '## Compensation', 'The Advisor receives options over 20,000 ordinary shares under the Larkspur Option Plan, vesting monthly over 24 months.',
 '## Confidentiality', 'The Advisor must keep Larkspur confidential information secret.',
 '## Governing law', 'New South Wales, Australia.',
 '## Signatures', 'Signed for Larkspur Systems Pty Ltd: ____________________ Date: __________', 'Signed by Tomas Varga: ____________________ Date: __________'])

save_text('contracts/executed/SAMPLE - Acme Corp Mutual NDA (signed).md', '''# Mutual Non-Disclosure Agreement

Effective date: 3 March 2026

Between **Larkspur Systems Pty Ltd** and **Acme Corporation**, a Delaware corporation (legal@acme.example).

## Purpose
The parties will exchange confidential information to evaluate a partnership on scheduling infrastructure.

## Term
Two years from the effective date. Confidentiality obligations survive for three years.

## Governing law
This Agreement is governed by the laws of the State of Delaware, and the parties submit to the courts of Delaware.

## Signatures
Larkspur Systems Pty Ltd: /s/ Morgan Reyes, CEO, 3 March 2026
Acme Corporation: /s/ Jane Smith, General Counsel (jane.smith@acme.example), 4 March 2026''')

save_docx('contracts/executed/SAMPLE - Beta Labs Services Agreement.docx', 'Master Services Agreement', [
 'This Master Services Agreement takes effect on 15 September 2026 between Larkspur Systems Inc., a Delaware corporation, and Beta Labs LLC (contact: ops@betalabs.example).',
 '## Fees', 'Beta Labs pays USD 4,000 per month for the Larkspur hosted service.',
 '## Non-solicitation', "Neither party will solicit the other party's employees for 12 months after termination.",
 '## Governing law', 'This Agreement is governed by Delaware law.',
 '## Signatures', 'Larkspur Systems Inc.: /s/ Morgan Reyes, 15 September 2026.', 'Beta Labs LLC: /s/ Maria Chen, 16 September 2026.'])

save_docx('contracts/executed/SAMPLE - Dana Whitlock Contractor Agreement 2026.docx', 'Contractor Services Agreement', [
 'Made on 10 January 2026 between Larkspur Systems Pty Ltd and Dana Whitlock (dana.whitlock@example.com).',
 '## Services', 'Product research and customer interviews, AUD 900 per day.',
 '## Restraint', 'For 6 months after the engagement the Contractor will not work for a direct competitor of Larkspur in Australia.',
 '## Governing law', 'New South Wales.',
 '## Signatures', 'Larkspur Systems Pty Ltd: /s/ Morgan Reyes, 10 January 2026.', 'Dana Whitlock: /s/ Dana Whitlock, 11 January 2026.'])

save_docx('contracts/executed/SAMPLE - Priya Nandakumar Contractor Services Agreement 28 October 2025.docx', 'Contractor Services Agreement', [
 'This Agreement is made on 28 October 2025 between Larkspur Systems Pty Ltd (ACN 123 456 789) and Priya Nandakumar of Melbourne, VIC (priya@nandakumar.example) ("Contractor").',
 '## Services', 'Platform engineering on the Larkspur scheduling platform, AUD 1,100 per day.',
 '## Term', 'From 1 November 2025 for 18 months.',
 '## Non-compete', 'During the engagement and for 6 months after it ends, the Contractor will not provide services to a business that competes with Larkspur in agent orchestration software, within Australia and New Zealand only.',
 '## Non-solicitation', 'For 6 months after the engagement the Contractor will not solicit Larkspur customers.',
 '## Governing law', 'Victoria, Australia.',
 '## Signatures', 'Larkspur Systems Pty Ltd: /s/ Morgan Reyes, 28 October 2025.', 'Priya Nandakumar: /s/ Priya Nandakumar, 29 October 2025.'])

save_text('contracts/SAMPLE - Larkspur Option Grant Deed - Tomas - DRAFT.md', '''# Option Grant Deed (DRAFT)

Date: 14 May 2026

Larkspur Systems Pty Ltd grants Tomas Varga 20,000 options under the Larkspur Systems ESOP Plan Rules, exercise price AUD 0.10, vesting monthly over 24 months with a 6 month cliff.

Governing law: New South Wales.

DRAFT - not for signature.''')

save_text('notes/SAMPLE - Pricing thoughts.md', '''# Pricing thoughts

We think USD 500 per server per month, seats bundled by role. Guests sold in packs.
Compare with competitor scheduling platforms; nobody we know offers a restraint-free trial.''')
# A decoy: says "Delaware" and "Tomas" without being a Delaware contract or a contract with Tomas.
save_text('notes/SAMPLE - Board meeting notes June 2026.md', '''# Board meeting, 20 June 2026

Attendees: Morgan Reyes, Casey Holt.
- Approved the contractor agreement with Tomas Varga (signed 1 June).
- Discussed Delaware flip for the US entity; no decision.
- Next meeting in September.''')
save_text('notes/SAMPLE - Garden plan.txt', 'Plant tomatoes in October. Compost the beds. Order seeds from the nursery.')
for r, _, fs in os.walk('.'):
    for f in sorted(fs): print(os.path.join(r, f))
