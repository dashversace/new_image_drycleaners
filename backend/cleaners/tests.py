from datetime import date
from decimal import Decimal

from django.contrib.auth.models import User
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import AuditLog, Customer, Order, OrderItem, Payment, Service, StatusHistory, UserProfile


class AdminDeleteTests(APITestCase):
    def setUp(self):
        self.admin = self.create_user('admin', 'Admin')
        self.client.force_authenticate(user=self.admin)

    def create_user(self, username, role):
        user = User.objects.create_user(username=username, password='StrongTestPassword!')
        UserProfile.objects.create(user=user, role=role)
        return user

    def test_admin_can_delete_user_without_deleting_order_history(self):
        staff = self.create_user('staff', 'Receptionist')
        customer = Customer.objects.create(name='Test Customer', phone='+263771234567')
        service = Service.objects.create(name='Test Service', price=Decimal('5.00'))
        order = Order.objects.create(
            customer=customer,
            received_by=staff,
            collection_date=date.today()
        )
        OrderItem.objects.create(
            order=order,
            service=service,
            service_name_snapshot=service.name,
            unit_price=Decimal('5.00'),
            quantity=1,
            subtotal=Decimal('5.00')
        )
        payment = Payment.objects.create(
            order=order,
            amount=Decimal('2.00'),
            received_by=staff
        )
        history = StatusHistory.objects.create(
            order=order,
            status='RECEIVED',
            changed_by=staff
        )
        old_audit = AuditLog.objects.create(user=staff, action='EXISTING_ACTION')

        response = self.client.delete(reverse('user-detail', args=[staff.pk]))

        self.assertEqual(response.status_code, 204)
        self.assertFalse(User.objects.filter(pk=staff.pk).exists())
        self.assertTrue(Order.objects.filter(pk=order.pk).exists())
        self.assertTrue(OrderItem.objects.filter(order=order).exists())
        payment.refresh_from_db()
        history.refresh_from_db()
        old_audit.refresh_from_db()
        self.assertIsNone(payment.received_by)
        self.assertIsNone(history.changed_by)
        self.assertIsNone(old_audit.user)
        self.assertTrue(AuditLog.objects.filter(action='DELETE_USER').exists())

    def test_admin_cannot_delete_their_own_account(self):
        response = self.client.delete(reverse('user-detail', args=[self.admin.pk]))

        self.assertEqual(response.status_code, 400)
        self.assertTrue(User.objects.filter(pk=self.admin.pk).exists())

    def test_non_admin_cannot_delete_users_or_services(self):
        receptionist = self.create_user('receptionist', 'Receptionist')
        target = self.create_user('target', 'Receptionist')
        service = Service.objects.create(name='Protected Service', price=Decimal('3.00'))
        self.client.force_authenticate(user=receptionist)

        user_response = self.client.delete(reverse('user-detail', args=[target.pk]))
        service_response = self.client.delete(reverse('service-detail', args=[service.pk]))

        self.assertEqual(user_response.status_code, 403)
        self.assertEqual(service_response.status_code, 403)
        self.assertTrue(User.objects.filter(pk=target.pk).exists())
        self.assertTrue(Service.objects.filter(pk=service.pk).exists())

    def test_deleting_used_service_deactivates_it_and_preserves_order(self):
        customer = Customer.objects.create(name='Service Customer', phone='+263771234568')
        service = Service.objects.create(name='Used Service', price=Decimal('4.00'))
        order = Order.objects.create(customer=customer, collection_date=date.today())
        item = OrderItem.objects.create(
            order=order,
            service=service,
            service_name_snapshot=service.name,
            unit_price=Decimal('4.00'),
            quantity=1,
            subtotal=Decimal('4.00')
        )

        response = self.client.delete(reverse('service-detail', args=[service.pk]))

        self.assertEqual(response.status_code, 200)
        service.refresh_from_db()
        self.assertFalse(service.is_active)
        self.assertTrue(Order.objects.filter(pk=order.pk).exists())
        self.assertTrue(OrderItem.objects.filter(pk=item.pk).exists())

    def test_admin_can_delete_unused_service(self):
        service = Service.objects.create(name='Unused Service', price=Decimal('2.00'))

        response = self.client.delete(reverse('service-detail', args=[service.pk]))

        self.assertEqual(response.status_code, 204)
        self.assertFalse(Service.objects.filter(pk=service.pk).exists())
