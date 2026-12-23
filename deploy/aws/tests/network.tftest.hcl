# The AWS provider is simulated: no account, no credential, nothing created.
mock_provider "aws" {
  mock_data "aws_ec2_instance_type_offerings" {
    defaults = { locations = ["us-east-1d", "us-east-1b"] }
  }
}

run "nothing_reaches_the_machine_from_outside" {
  command = plan

  assert {
    condition     = length(aws_security_group.machine.ingress) == 0
    error_message = "the machine's security group has an inbound rule"
  }
}
