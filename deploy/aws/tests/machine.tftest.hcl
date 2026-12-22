# The AWS provider is simulated: no account, no credential, nothing created.
mock_provider "aws" {
  mock_data "aws_ec2_instance_type_offerings" {
    defaults = { locations = ["us-east-1d", "us-east-1b"] }
  }
  mock_data "aws_caller_identity" {
    defaults = { account_id = "111122223333" }
  }
  mock_data "aws_ssm_parameter" {
    defaults = { insecure_value = "ami-00000000000000000" }
  }
}

override_resource {
  target = aws_ecr_repository.service
  values = {
    arn            = "arn:aws:ecr:us-east-1:111122223333:repository/charge-service"
    repository_url = "111122223333.dkr.ecr.us-east-1.amazonaws.com/charge-service"
  }
}

override_resource {
  target = aws_ecr_repository.provider
  values = {
    arn            = "arn:aws:ecr:us-east-1:111122223333:repository/fake-provider"
    repository_url = "111122223333.dkr.ecr.us-east-1.amazonaws.com/fake-provider"
  }
}

run "the_machine_is_closed_and_costs_what_the_table_says" {
  command = apply

  assert {
    condition     = aws_instance.machine.metadata_options[0].http_tokens == "required" && aws_instance.machine.metadata_options[0].http_put_response_hop_limit == 1
    error_message = "a container could read the machine's credentials"
  }

  # Another group on the machine could open it, whatever the closed one says.
  assert {
    condition     = length(aws_instance.machine.vpc_security_group_ids) == 1 && contains(aws_instance.machine.vpc_security_group_ids, aws_security_group.machine.id)
    error_message = "the machine wears another security group than the closed one"
  }

  assert {
    condition     = aws_subnet.public.availability_zone == "us-east-1b"
    error_message = "the subnet is not in a zone that offers the machine type"
  }

  assert {
    condition     = aws_instance.machine.root_block_device[0].encrypted
    error_message = "the disk is not encrypted"
  }

  assert {
    condition     = aws_instance.machine.credit_specification[0].cpu_credits == "standard"
    error_message = "a busy t4g would be billed beyond its hourly price"
  }

  # EC2 refuses a longer start script.
  assert {
    condition     = length(aws_instance.machine.user_data) < 16384
    error_message = "the start script is longer than EC2 accepts"
  }
}

run "an_x86_machine_is_refused" {
  command = plan

  variables {
    instance_type = "t3.small"
  }

  expect_failures = [var.instance_type]
}
