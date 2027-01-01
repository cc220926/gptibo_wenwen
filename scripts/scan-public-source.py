#!/usr/bin/env python3
"""Check tracked source (or an exported tree) without printing matched values.

This is a release guard for private artifacts and unexpected outbound hosts.
Run Gitleaks as well; neither check is a guarantee against all disclosures.
"""
import argparse
import hashlib
import ipaddress
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit

PUBLIC_HOSTS = {
    'api.cloudflare.com', 'challenges.cloudflare.com', 'developers.cloudflare.com',
    'api.resend.com', 'api.telegram.org', 'open.feishu.cn', 't.me',
    'qyapi.weixin.qq.com', 'sctapi.ftqq.com', 'push.ft07.com', 'open.larksuite.com',
    'openapi.alipay.com', 'openapi-sandbox.dl.alipaydev.com', 'qr.alipay.com',
    'api.z-pay.cn', 'zpayz.cn', 'mzf.mapay.cn', 'api.gptibo.com',
    'chatgpt.com', 'api.openai.com', 'cdn.auth0.com',
    'github.com', 'raw.githubusercontent.com', 'registry.npmjs.org',
    # XML sitemap namespace, not an outbound service integration.
    'www.sitemaps.org',
    # JSON-LD vocabulary identifier in public HTML, never fetched by the Worker.
    'schema.org',
    # Operator-run indexing notifications (scripts/seo/push-indexing.mjs); the Worker never calls them.
    'api.indexnow.org', 'data.zz.baidu.com',
    'www.w3.org', 'www.apache.org', 'ui.shadcn.com', 'transitions.dev', 'vite.dev',
    'www.duolingo.com', 'www.duolingo.cn', 'd35aaqx5ub95lt.cloudfront.net',
}
BINARY_ASSETS = {'public/email-logo.png', 'public/email-shop.png', 'src/assets/hero.png'}
# Reviewed artwork bytes; changed files must be reviewed again.
REVIEWED_BINARY_ASSETS = {
    'public/images/guides/billing.webp': 'bb8046c4b90b05a4eb9c252695fe5dd3fb96872e5b90d550ff6ea0b060ada60e',
    'public/images/guides/bind.webp': '32dd902836465d3d868b7765b4d98ae3b9bdad2ea3cc3b954ed4960a1111f2f4',
    'public/images/guides/menu.webp': '3952d364facb11879eaf3dd4eb90659db72437cde17de6b63e3703ee8cead356',
    'public/images/guides/methods.webp': '4c25818240e63722428066e92a3ad8e0e634b50d04ac64b08990cc57ef554282',
    'public/images/guides/otp.webp': '481fee21ad5b7a003ff050e1c10d5540f9ddcea58be72ae75014aa8a9bf33e24',
    'public/images/guides/signin.webp': '4dc49fb4b341546a7a83d752736fa47b36ac32834e9888a7025d438de414edd7',
    'public/images/og-default.png': '7f5d1ad2f53b4f60f4106cc06d735e2f7fa00502dbfab6125ea03a47eedb58d9',
    'public/products/claude-api-original-motion.webp': 'd5b7b558607e866f87312ef934296fe55f512fb441244e5833ca0fddc7382230',
    'public/feedback/service-feedback.png': '2bfb81c197fb9831c07cc6fad0637c94b60f9f5a371c3bdec32f0608f1e15505',
    'public/feedback/renewal-inquiry.png': '24ed5dbbfd311321edfabc5eea53c097c9345a8b3c298e040ce0e95045b1009e',
    'public/feedback/refund-conversation.png': 'd83f6e8d2baf5c77941036a8d5fbc4023ac6ea2018045fec1785891085ab7c75',
    'public/feedback/friend-referral.png': 'badbf0db08cdcb58a5529195feaba4cb8853d1dc26143eb27744fcd57d699bdd',
    'public/feedback/activation-followup.png': 'f7a036cbdceeab1881500dd05012bd151bd8ea1f492ba2837360d45be222c653',
    'public/feedback/early-renewal.png': 'd0c8081305b9dee2c28be2cc6311b68801df03a4ff88689d8496b2510c68e622',
    'public/feedback/recharge-confirmed.png': '5aae4f41151039f8f2d1056dca37af8559352cdfe8f2d08248ce78f2de04d3ac',
}
# Original JPEG encodings of the six already-reviewed feedback images.
STOREFRONT_FEEDBACK = {
    'public/feedback/storefront/service-feedback.jpg': 'd677078584f258f51cd35d902463acf66992d7664878cf3e06ccb07edf3ca330',
    'public/feedback/storefront/friend-referral.jpg': 'e04839b1a7721abdc21ade53de18b8569735b77146282642082e77c627b38b16',
    'public/feedback/storefront/renewal-inquiry.jpg': '2672a44e2aeb66495b5286a3f69ceb1f0c7224f207580035f00ce91870ab04dc',
    'public/feedback/storefront/recharge-confirmed.jpg': 'a6cc94529636ef7ebe697f73f9f3d422fd1b4190cb95f80e1d6fb32a9861f205',
    'public/feedback/storefront/activation-followup.jpg': '379d9c877693d9a075fbb64be42f7ad45437378711775f6248b1fba24eae138d',
    'public/feedback/storefront/refund-conversation.jpg': 'd6e5157a14c145689ed9063231d5fb500c2fe8e2543c8b0feed84b92bdce6dce',
}
FORBIDDEN_PARTS = {'.git', '.secrets', '.imports', '.admin-auth', '.xgift-private',
                   'node_modules', 'dist', '.preview', '.wrangler', 'artifacts', '__pycache__'}
FORBIDDEN_SUFFIXES = {'.pem', '.key', '.p12', '.pfx', '.sqlite', '.db', '.dump',
                      '.backup', '.har', '.log', '.zip', '.gz', '.exe'}
SECRET = re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\r\n]+[A-Za-z0-9+/]{20}')
TOKEN = re.compile(r'\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[A-Z0-9]{16}|sk-(?:proj-)?[A-Za-z0-9_-]{30,})\b')
URL = re.compile(r'https?://[A-Za-z0-9_.:@/-]+')
CLOUD_ID = re.compile(r'"(?:account_id|zone_id|database_id)"\s*:\s*"([a-fA-F0-9-]+)"')


def allowed_host(host):
    host = host.lower()
    if host in PUBLIC_HOSTS or host in {'localhost', '127.0.0.1', '0.0.0.0', '::1', 'example.com', 'example.org', 'example.net'}:
        return True
    if host.endswith(('.example.com', '.example.org', '.example.net', '.example', '.test', '.invalid')):
        return True
    # Explicit test fixtures for public authentication infrastructure.
    if host == 'team.cloudflareaccess.com':
        return True
    try:
        return not ipaddress.ip_address(host).is_global
    except ValueError:
        return False


def scan(root, files):
    findings = []
    for name in sorted(files):
        path = root / name
        if path.is_symlink():
            findings.append((name, 0, 'symlink forbidden in public export'))
            continue
        if not path.exists():
            continue  # Deleted tracked file in a preparation branch.
        if not path.is_file():
            continue
        parts = Path(name).parts
        if (FORBIDDEN_PARTS.intersection(parts) or path.suffix in FORBIDDEN_SUFFIXES
                or (path.name.startswith('.env') and not path.name.endswith('.example'))
                or (path.name.startswith('.dev.vars') and not path.name.endswith('.example'))
                or name.startswith(('services/platform/', 'services/xgift/'))):
            findings.append((name, 0, 'private/runtime artifact'))
            continue
        data = path.read_bytes()
        if name in STOREFRONT_FEEDBACK:
            if hashlib.sha256(data).hexdigest() != STOREFRONT_FEEDBACK[name] or not data.startswith(b'\xff\xd8\xff'):
                findings.append((name, 0, 'reviewed feedback image changed'))
            continue
        if name in REVIEWED_BINARY_ASSETS:
            expected_format = (data[:4] == b'RIFF' and data[8:12] == b'WEBP') if path.suffix == '.webp' else data.startswith(b'\x89PNG\r\n\x1a\n')
            if hashlib.sha256(data).hexdigest() != REVIEWED_BINARY_ASSETS[name] or not expected_format:
                findings.append((name, 0, 'reviewed binary asset changed'))
            continue
        try:
            source = data.decode('utf-8')
        except UnicodeDecodeError:
            if name not in BINARY_ASSETS or not data.startswith(b'\x89PNG\r\n\x1a\n'):
                findings.append((name, 0, 'unreviewed binary asset'))
            continue
        for rule, pattern in [('private key', SECRET), ('credential token', TOKEN)]:
            for match in pattern.finditer(source):
                findings.append((name, source.count('\n', 0, match.start()) + 1, rule))
        for match in CLOUD_ID.finditer(source):
            if set(match.group(1)) - {'0', '-'}:
                findings.append((name, source.count('\n', 0, match.start()) + 1, 'non-placeholder cloud resource ID'))
        if path.name == 'package-lock.json':
            continue  # Dependency integrity is checked by npm ci and Gitleaks.
        for line, text in enumerate(source.splitlines(), 1):
            for match in URL.finditer(text):
                try:
                    parsed_url = urlsplit(match.group())
                    host = parsed_url.hostname or ''
                except ValueError:
                    findings.append((name, line, 'malformed URL requires review'))
                    continue
                # Ignore templates and incomplete expression/regex fragments.
                if '.' not in host or host.endswith('.'):
                    continue
                # Existing public storefront URL in the historical release record only.
                documented_storefront = name == 'docs/seo-production-release.md' and host == 'gptpay1688.com'
                # Public buyer-facing link. Scoping this to the mail template and its fixture
                # leaves every other reference to that host subject to the normal guard.
                codex_redemption = parsed_url.scheme == 'https' and (name, parsed_url.netloc, parsed_url.path) in (
                    ('shared/codex-sms-redemption.ts', 'ai.aikm.workers.dev', '/'),
                    ('tests/muse-native.test.ts', 'ai.aikm.workers.dev', '/'),
                    ('tests/muse-native.test.ts', 'ai.aikm.workers.dev', '/guide'),
                    ('tests/muse-native.test.ts', 'sms.llvi.de', '/'),
                )
                # Approved storefront shortcut only. Other paths or files still fail review.
                sms_storefront = (
                    name == 'shared/storefront-sales.ts'
                    and parsed_url.scheme == 'https' and parsed_url.netloc == 'aisvip1688.com'
                    and parsed_url.path == '/products/us-sms-verification'
                    and text[match.end():].startswith("'")
                )
                # The existing Apple ID shortcut contains a percent-encoded space.
                # Check the entire declaration, including the part beyond URL's match.
                apple_storefront = (
                    name == 'src/lib/apple-id.ts'
                    and parsed_url.scheme == 'https' and parsed_url.netloc == 'aisvip1688.com'
                    and text == f"export const appleIdPurchaseUrl = 'https://{parsed_url.netloc}/products/apple%20id'"
                )
                # Allow only the exact official documentation URLs cited in help articles.
                help_reference = (
                    name in {'shared/public-help.ts', 'shared/chatgpt-guides.ts'} and parsed_url.scheme == 'https'
                    and not parsed_url.query and not parsed_url.fragment
                    and (parsed_url.netloc, parsed_url.path) in {
                        ('developers.openai.com', '/codex/pricing/'),
                        ('help.openai.com', '/en/articles/10421635-multicurrency-billing'),
                        ('help.openai.com', '/en/articles/10471989-openai-account-sharing-policy'),
                        ('help.openai.com', '/en/articles/10562188-openai-account-warnings-safety-suspensions-and-closures'),
                        ('help.openai.com', '/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business'),
                        ('help.openai.com', '/en/articles/12642688-using-credits-for-flexible-usage-in-chatgpt-personal-plans'),
                        ('help.openai.com', '/en/articles/20001043-how-do-i-avoid-being-charged-twice-if-i-subscribe-to-chatgpt-on-ios-android-and-the-web'),
                        ('help.openai.com', '/en/articles/20001056-troubleshooting-chatgpt-subscription-access-and-account-changes'),
                        ('help.openai.com', '/en/articles/6950777-what-is-chatgpt-plus'),
                        ('help.openai.com', '/en/articles/7232916-why-was-my-credit-card-declined'),
                        ('help.openai.com', '/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories'),
                        ('help.openai.com', '/en/articles/9793128-about-chatgpt-pro-tiers'),
                        ('help.openai.com', '/en/articles/10169521-projects-in-chatgpt'),
                        ('help.openai.com', '/en/articles/20001257-managing-active-sessions-in-chatgpt'),
                        ('help.openai.com', '/en/articles/6614161-how-can-i-contact-support'),
                        ('help.openai.com', '/en/articles/7232895-how-do-i-request-a-refund-for-my-chatgpt-subscription'),
                        ('help.openai.com', '/en/articles/7232927-canceling-your-chatgpt-subscription'),
                        ('help.openai.com', '/en/articles/7242625-report-fraudulent-chatgpt-or-api-credit-purchase-charges'),
                        ('help.openai.com', '/en/articles/7426629-why-cant-i-log-in-to-chatgpt'),
                        ('help.openai.com', '/en/articles/7730893-data-controls-in-chatgpt'),
                        ('help.openai.com', '/en/articles/7967234-managing-multi-factor-authentication-mfa'),
                        ('help.openai.com', '/en/articles/7996703-troubleshooting-chatgpt-error-messages'),
                        ('help.openai.com', '/en/articles/8590148-memory-in-chatgpt'),
                        ('help.openai.com', '/en/articles/8914046-temporary-chat-in-chatgpt'),
                        ('help.openai.com', '/en/articles/9889414-why-am-i-being-asked-to-verify-my-login'),
                        ('help.openai.com', '/zh-hans-cn/articles/12356340-finding-past-chatgpt-invoices'),
                        ('status.openai.com', '/'),
                        ('support.apple.com', '/zh-cn/118223'),
                        ('support.apple.com', '/zh-cn/118428'),
                    }
                )
                if not (allowed_host(host) or documented_storefront or codex_redemption or sms_storefront or apple_storefront or help_reference):
                    findings.append((name, line, 'unexpected external host'))
    return sorted(set(findings))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tree', type=Path, help='scan an exported source directory, including hidden files')
    args = parser.parse_args()
    if args.tree:
        root = args.tree.resolve()
        files = [str(p.relative_to(root)) for p in root.rglob('*') if p.is_file() or p.is_symlink()]
    else:
        root = Path(__file__).resolve().parents[1]
        files = subprocess.check_output(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], cwd=root).decode().split('\0')
        files = [name for name in files if name]
    findings = scan(root, files)
    for name, line, rule in findings:
        print(f'{name}:{line}: {rule}')
    print(f'Public-source scan: {len(files)} paths checked, {len(findings)} findings. Values are never printed.')
    return bool(findings)


if __name__ == '__main__':
    sys.exit(main())
