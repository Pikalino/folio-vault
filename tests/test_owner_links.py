import unittest
from unittest.mock import Mock

from folio_links import SITE, create_link

MAIL = "fixture@example.test"
KEY = "sb_secret_fixture"


class OwnerLinks(unittest.TestCase):
    def test_invite_and_recovery(self):
        for kind in ("invite", "recovery"):
            send = Mock(side_effect=[{"disable_signup": True}, {
                "verification_type": kind, "email": MAIL, "hashed_token": "a" * 56}])
            self.assertEqual(create_link(kind, MAIL, KEY, send), f"{SITE}/#setup={kind}&token_hash={'a' * 56}")
            self.assertEqual(send.call_args_list[1].args, ("/admin/generate_link", KEY, {"type":kind,"email":MAIL}))

    def test_project_must_be_closed(self):
        for settings in ({}, {"disable_signup": False}, {"disable_signup": True, "external": {"anonymous_users": True}}):
            send = Mock(return_value=settings)
            with self.assertRaises(ValueError):
                create_link("invite", MAIL, KEY, send)
            send.assert_called_once_with("/settings", KEY)

    def test_wrong_recipient_or_token(self):
        for field,value in (("email","other@example.test"),("verification_type","magiclink"),("hashed_token","bad")):
            result = {"email":MAIL, "verification_type":"invite", "hashed_token":"a"*56, field:value}
            send = Mock(side_effect=[{"disable_signup":True},result])
            with self.assertRaises(ValueError):
                create_link("invite", MAIL, KEY, send)

    def test_invalid_inputs_never_leave_pc(self):
        for args in (("signup",MAIL,KEY),("invite","bad",KEY),("invite",MAIL,"wrong")):
            send=Mock()
            with self.assertRaises(ValueError):
                create_link(*args,send)
            send.assert_not_called()
