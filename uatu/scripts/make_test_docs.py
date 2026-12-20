#!/usr/bin/env python3
"""Génère les documents factices de la page de test Uatu (section « Documents liés »).
Usage : python3 make_test_docs.py <dossier de sortie>. Bibliothèque standard seulement."""
import sys, os, zipfile, zlib

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
P = lambda n: os.path.join(OUT, n)

# ---------------------------------------------------------------- PDF
def pdf(path, objs, info_ref=None, version='1.4'):
    out = bytearray(b'%PDF-' + version.encode() + b'\n%\xe2\xe3\xcf\xd3\n')
    offs = []
    for i, o in enumerate(objs, 1):
        offs.append(len(out))
        out += b'%d 0 obj\n' % i + o + b'\nendobj\n'
    x = len(out)
    out += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1)
    for o in offs: out += b'%010d 00000 n \n' % o
    trailer = b'/Size %d /Root 1 0 R' % (len(objs) + 1)
    if info_ref: trailer += b' /Info %d 0 R' % info_ref
    out += b'trailer\n<< ' + trailer + b' >>\nstartxref\n%d\n%%%%EOF\n' % x
    open(path, 'wb').write(out)

def page(text, font_ref):
    content = b'BT /F1 22 Tf 60 760 Td (' + text.encode('latin-1') + b') Tj ET'
    return content

def stream(dict_extra, data):
    return b'<< /Length %d %s >>\nstream\n' % (len(data), dict_extra) + data + b'\nendstream'

XMP = '''<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/" xmlns:stEvt="http://ns.adobe.com/xap/1.0/sType/ResourceEvent#"
    xmp:CreatorTool="{tool}" xmp:CreateDate="{created}" xmp:ModifyDate="{modified}" xmp:MetadataDate="{modified}"
    pdf:Producer="{producer}" xmpMM:DocumentID="uuid:0f1e2d3c-uatu-test-{tag}" xmpMM:OriginalDocumentID="xmp.did:UATU-ORIG-{tag}">
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">{title}</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>{author}</rdf:li></rdf:Seq></dc:creator>
   <xmpMM:History><rdf:Seq>
    <rdf:li rdf:parseType="Resource"><stEvt:action>created</stEvt:action><stEvt:softwareAgent>Adobe InDesign 19.0 (Macintosh)</stEvt:softwareAgent></rdf:li>
    <rdf:li rdf:parseType="Resource"><stEvt:action>saved</stEvt:action><stEvt:softwareAgent>Adobe Acrobat Pro 24.2</stEvt:softwareAgent></rdf:li>
   </rdf:Seq></xmpMM:History>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>'''

def make_pdf_plain():
    xmp = XMP.format(tool='Microsoft Word pour Microsoft 365', created='2024-03-12T09:14:00+01:00', modified='2024-07-15T18:01:44+02:00',
                     producer='Microsoft: Print To PDF', tag='rapport', title='Rapport annuel 2024 (factice)', author='Jean Testeur').encode('utf-8')
    c1 = page('Rapport annuel 2024 - document factice Uatu', 4); c2 = page('Page 2 - confidentiel (factice)', 4)
    objs = [
        b'<< /Type /Catalog /Pages 2 0 R /Metadata 8 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>',
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        stream(b'', c1),
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 7 0 R /Resources << /Font << /F1 4 0 R >> >> >>',
        stream(b'', c2),
        stream(b'/Type /Metadata /Subtype /XML', xmp),
        # Info : Author en UTF-16BE (accents), Company non standard
        b'<< /Title (Rapport annuel 2024 \\(factice\\)) /Author <FEFF004A00E9007200F4006D0065002000460061006300740069006300650020002F0020004A00650061006E00200054006500730074006500750072> '
        b'/Subject (Bilan interne) /Keywords (uatu, test, confidentiel) /Creator (Microsoft\\256 Word pour Microsoft 365) '
        b'/Producer (Microsoft: Print To PDF) /Company (UATU TEST SAS) /CreationDate (D:20240312091400+01\'00\') /ModDate (D:20240715180144+02\'00\') >>',
    ]
    pdf(P('rapport-annuel-2024.pdf'), objs, info_ref=9)

def make_pdf_compressed():
    xmp = XMP.format(tool='Adobe InDesign 19.0 (Macintosh)', created='2023-11-02T08:15:00Z', modified='2024-01-20T11:00:00Z',
                     producer='Adobe PDF Library 17.0', tag='plaquette', title='Plaquette commerciale (factice)', author='Marie Factice').encode('utf-8')
    z = zlib.compress(xmp)
    c1 = page('Plaquette - metadonnees XMP dans un flux compresse', 4)
    objs = [
        b'<< /Type /Catalog /Pages 2 0 R /Metadata 6 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>',
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        stream(b'', c1),
        stream(b'/Type /Metadata /Subtype /XML /Filter /FlateDecode', z),
    ]
    pdf(P('plaquette-compressee.pdf'), objs, version='1.6')

def make_pdf_clean():
    objs = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>',
            b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', stream(b'', page('PDF nettoye : aucune metadonnee', 4))]
    pdf(P('fiche-nettoyee.pdf'), objs)

# ---------------------------------------------------------------- OOXML
CT = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>{over}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>'
RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="{main}"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>'
def core(title, creator, lastmod, created, modified, printed='', revision='7', keywords='', desc=''):
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            f'<dc:title>{title}</dc:title><dc:subject>Document factice Uatu</dc:subject><dc:creator>{creator}</dc:creator><cp:keywords>{keywords}</cp:keywords><dc:description>{desc}</dc:description>'
            f'<cp:lastModifiedBy>{lastmod}</cp:lastModifiedBy><cp:revision>{revision}</cp:revision>' + (f'<cp:lastPrinted>{printed}</cp:lastPrinted>' if printed else '') +
            f'<dcterms:created xsi:type="dcterms:W3CDTF">{created}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">{modified}</dcterms:modified><cp:category>Test</cp:category></cp:coreProperties>')
def app(application, version, company, manager='', template='', total='0'):
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
            f'<Template>{template}</Template><TotalTime>{total}</TotalTime><Application>{application}</Application><Company>{company}</Company><Manager>{manager}</Manager><AppVersion>{version}</AppVersion></Properties>')
def zwrite(path, files):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, data in files:
            z.writestr(zipfile.ZipInfo(name) if name != 'mimetype' else name, data, compress_type=zipfile.ZIP_STORED if name == 'mimetype' else zipfile.ZIP_DEFLATED)

W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
def make_docx():
    doc = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document {W}><w:body>'
           '<w:p><w:r><w:t>Note interne factice pour tester Uatu.</w:t></w:r></w:p>'
           '<w:p><w:r><w:t xml:space="preserve">Budget prévu : </w:t></w:r>'
           '<w:del w:id="1" w:author="Paul Exemple" w:date="2024-07-10T14:02:00Z"><w:r><w:delText>120 000 €</w:delText></w:r></w:del>'
           '<w:ins w:id="2" w:author="Paul Exemple" w:date="2024-07-10T14:02:00Z"><w:r><w:t>95 000 €</w:t></w:r></w:ins></w:p>'
           '<w:p><w:commentRangeStart w:id="0"/><w:r><w:t>Livraison prévue en septembre.</w:t></w:r><w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r></w:p>'
           '<w:p><w:ins w:id="3" w:author="Luc Factice" w:date="2024-07-12T09:30:00Z"><w:r><w:t>Ajout de Luc (modification suivie).</w:t></w:r></w:ins></w:p>'
           '</w:body></w:document>')
    comments = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:comments {W}><w:comment w:id="0" w:author="Sophie Relectrice" w:date="2024-07-11T16:45:00Z" w:initials="SR"><w:p><w:r><w:t>Date à confirmer avec le client (commentaire factice).</w:t></w:r></w:p></w:comment></w:comments>')
    rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/></Relationships>'
    over = '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>'
    zwrite(P('note-interne.docx'), [
        ('[Content_Types].xml', CT.format(over=over)), ('_rels/.rels', RELS.format(main='word/document.xml')),
        ('word/document.xml', doc), ('word/comments.xml', comments), ('word/_rels/document.xml.rels', rels),
        ('docProps/core.xml', core('Note interne - budget 2025 (factice)', 'Jean Testeur', 'Paul Exemple', '2024-07-01T08:00:00Z', '2024-07-12T09:31:00Z', printed='2024-07-12T10:00:00Z', revision='12', keywords='budget; confidentiel', desc='Ne pas diffuser (factice)')),
        ('docProps/app.xml', app('Microsoft Office Word', '16.0000', 'UATU TEST SAS', manager='Directrice factice', template='Modele_Note_UATU.dotm', total='184')),
    ])

def make_xlsx():
    S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    wb = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook {S}><sheets>'
          '<sheet name="Budget" sheetId="1" r:id="rId1"/><sheet name="Salaires (confidentiel)" sheetId="2" state="hidden" r:id="rId2"/><sheet name="Calculs" sheetId="3" state="veryHidden" r:id="rId3"/></sheets></workbook>')
    sheet = lambda v: f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet {S}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>{v}</t></is></c></row></sheetData></worksheet>'
    rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + ''.join(f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>' for i in (1, 2, 3)) + '</Relationships>'
    over = '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + ''.join(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in (1, 2, 3))
    zwrite(P('budget-2025.xlsx'), [
        ('[Content_Types].xml', CT.format(over=over)), ('_rels/.rels', RELS.format(main='xl/workbook.xml')),
        ('xl/workbook.xml', wb), ('xl/_rels/workbook.xml.rels', rels),
        ('xl/worksheets/sheet1.xml', sheet('Budget factice')), ('xl/worksheets/sheet2.xml', sheet('Feuille masquée : salaires factices')), ('xl/worksheets/sheet3.xml', sheet('Feuille très masquée')),
        ('docProps/core.xml', core('Budget 2025 (factice)', 'Marie Factice', 'Jean Testeur', '2024-09-01T10:00:00Z', '2024-12-01T17:20:00Z')),
        ('docProps/app.xml', app('Microsoft Excel', '16.0300', 'UATU TEST SAS')),
    ])

def make_pptx():
    over = '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>'
    pres = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>'
    zwrite(P('presentation-client.pptx'), [
        ('[Content_Types].xml', CT.format(over=over)), ('_rels/.rels', RELS.format(main='ppt/presentation.xml')), ('ppt/presentation.xml', pres),
        ('docProps/core.xml', core('Présentation client (factice)', 'Luc Factice', 'Agence Factice - Stagiaire', '2024-05-20T13:00:00Z', '2024-05-22T08:45:00Z')),
        ('docProps/app.xml', app('Microsoft Macintosh PowerPoint', '16.0000', 'Agence Factice', total='97')),
    ])

# ---------------------------------------------------------------- OpenDocument
def odf(name, mime, title, initial, last, created, modified, generator, printed_by=''):
    meta = ('<?xml version="1.0" encoding="UTF-8"?>\n<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.3"><office:meta>'
            f'<meta:generator>{generator}</meta:generator><dc:title>{title}</dc:title><dc:subject>Document factice Uatu</dc:subject><meta:initial-creator>{initial}</meta:initial-creator><dc:creator>{last}</dc:creator>'
            f'<meta:creation-date>{created}</meta:creation-date><dc:date>{modified}</dc:date>' + (f'<meta:printed-by>{printed_by}</meta:printed-by><meta:print-date>{modified}</meta:print-date>' if printed_by else '') +
            '<meta:editing-cycles>9</meta:editing-cycles><meta:editing-duration>PT2H14M30S</meta:editing-duration><meta:keyword>uatu</meta:keyword></office:meta></office:document-meta>')
    content = '<?xml version="1.0" encoding="UTF-8"?>\n<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.3"><office:body/></office:document-content>'
    manifest = f'<?xml version="1.0" encoding="UTF-8"?>\n<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="{mime}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/></manifest:manifest>'
    zwrite(P(name), [('mimetype', mime), ('meta.xml', meta), ('content.xml', content), ('META-INF/manifest.xml', manifest)])

# ---------------------------------------------------------------- RTF et ancien .doc
RTF = (r'{\rtf1\ansi\deff0{\fonttbl{\f0 Helvetica;}}{\info{\title Lettre de mission (factice)}{\author Jean Testeur}{\operator Paul Exemple}'
       r'{\company UATU TEST SAS}{\creatim\yr2024\mo6\dy3\hr9\min5}{\revtim\yr2024\mo6\dy4\hr17\min42}}'
       r'\f0\fs24 Lettre de mission factice pour tester Uatu.\par}')

make_pdf_plain(); make_pdf_compressed(); make_pdf_clean(); make_docx(); make_xlsx(); make_pptx()
odf('compte-rendu.odt', 'application/vnd.oasis.opendocument.text', 'Compte rendu de réunion (factice)', 'Marie Factice', 'Sophie Relectrice', '2024-04-02T10:00:00', '2024-04-03T18:30:00', 'LibreOffice/24.2.4.2$MacOSX_AARCH64', printed_by='Sophie Relectrice')
odf('inventaire.ods', 'application/vnd.oasis.opendocument.spreadsheet', 'Inventaire matériel (factice)', 'Luc Factice', 'Luc Factice', '2023-10-10T08:00:00', '2024-02-14T12:00:00', 'LibreOffice/7.6.4.1$Windows_X86_64')
odf('diaporama.odp', 'application/vnd.oasis.opendocument.presentation', 'Diaporama formation (factice)', 'Jean Testeur', 'Marie Factice', '2024-01-08T09:00:00', '2024-01-09T16:00:00', 'LibreOffice/24.2.0.3$Linux_X86_64')
open(P('lettre-mission.rtf'), 'w', encoding='latin-1').write(RTF)
print('ok', sorted(os.listdir(OUT)))
